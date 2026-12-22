/**
 * Launch and supervise `package manager run <script>` for one package
 * directory, keeping only what the browser half needs: status, exit code, the
 * last output line, and any loopback URL the output announced.
 *
 * No PTY and no stdin: these are build/dev commands, not an interactive shell.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import type { RunScriptsConfig } from './config.ts'
import { LogRing, type LogStream } from './log.ts'
import { OutputParser } from './preview.ts'
import type {
  PackageManager, ProcIdentity, ProcRow, RunLedgerEntry, RunLog, RunStatus, RunSummary,
} from './protocol.ts'

/** How long a stop waits for SIGTERM before SIGKILL. */
const STOP_GRACE_MS = 4000

/** How long an unload waits for a script to cascade its own cleanup. */
const DISPOSE_GRACE_MS = 2000

/** How often a running script's descendants are written to the ledger. */
const LEDGER_SNAPSHOT_MS = 3000

/**
 * The slice of the on-disk ledger this manager writes.
 *
 * Declared structurally rather than imported so the supervisor stays usable
 * without a ledger at all, which is what the unit tests do.
 */
export interface LedgerLike {
  write(entry: RunLedgerEntry): Promise<void>
}

/** The slice of the process probe the descendant snapshot reads. */
export interface ProbeLike {
  table(): Promise<ProcRow[] | null>
  cwdOf(pid: number): Promise<string | null>
}

/** What a caller may hand the manager beyond the configuration. */
export interface RunManagerOptions {
  /** Persisted record of every launch; absent in tests and on unsupported platforms. */
  readonly ledger?: LedgerLike
  /** Process table used to snapshot descendants; absent leaves the ledger root-only. */
  readonly probe?: ProbeLike
  /** Identity of this plugin load, so a reload's leftovers are recognisable. */
  readonly bootId?: string
}

/** Extra directories searched when the inherited PATH misses a package manager. */
const FALLBACK_BIN_DIRECTORIES = [
  '/opt/homebrew/bin',
  '/opt/homebrew/sbin',
  '/usr/local/bin',
  '/usr/bin',
  '/bin',
  '~/.local/bin',
  '~/.bun/bin',
  '~/.volta/bin',
  '~/.local/share/pnpm',
  '~/.fnm/aliases/default/bin',
]

/** Binary names to look for, per manager and platform. */
function binaryNames(manager: PackageManager): string[] {
  if (process.platform !== 'win32') return [manager]
  return [`${manager}.cmd`, `${manager}.exe`, `${manager}.bat`, manager]
}

/** Answer whether one absolute path is an executable file. */
function executable(target: string): boolean {
  try {
    accessSync(target, constants.X_OK)
    return true
  } catch {
    try {
      accessSync(target, constants.F_OK)
      return process.platform === 'win32'
    } catch {
      return false
    }
  }
}

/** Expand a leading `~` and a leading `$HOME`. */
function expandHome(directory: string): string {
  if (directory.startsWith('~/')) return path.join(homedir(), directory.slice(2))
  if (directory === '~') return homedir()
  return directory
}

/**
 * Resolve a package manager binary from the inherited PATH, then from the
 * well-known install locations a GUI-launched app does not inherit.
 * @param manager - detected or configured package manager.
 * @param envPath - PATH the child would inherit.
 * @returns an absolute executable path, or `null` when it cannot be found.
 */
export function resolveBinary(manager: PackageManager, envPath: string | undefined): string | null {
  const seen = new Set<string>()
  const directories: string[] = []
  for (const entry of (envPath ?? '').split(path.delimiter)) {
    const expanded = expandHome(entry.trim())
    if (expanded === '' || seen.has(expanded)) continue
    seen.add(expanded)
    directories.push(expanded)
  }
  for (const entry of FALLBACK_BIN_DIRECTORIES) {
    const expanded = expandHome(entry)
    if (seen.has(expanded)) continue
    seen.add(expanded)
    directories.push(expanded)
  }
  for (const name of binaryNames(manager)) {
    for (const directory of directories) {
      const candidate = path.join(directory, name)
      if (executable(candidate)) return candidate
    }
  }
  return null
}

/** Build the child environment: inherited, minus Electron's node switch, without colour. */
function childEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  return env
}

/** What the Host already validated about one launch. */
export interface StartRunRequest {
  readonly root: string
  readonly repoName: string
  readonly repoRelPath: string
  readonly packageRelPath: string
  readonly packageName: string | null
  readonly dir: string
  readonly packageManager: PackageManager
  readonly script: string
}

/** Mutable supervision state for one run. */
interface RunRecord {
  readonly dir: string
  /** Repository and package identity, written to the ledger and echoed by the card. */
  readonly repoName: string
  readonly repoRelPath: string
  readonly packageRelPath: string
  readonly packageManager: PackageManager
  summary: MutableRunSummary
  child: ChildProcess | null
  /** Pid of the process this plugin started; the ledger's root identity. */
  rootPid: number | null
  readonly parser: OutputParser
  /** Retained output tail, served to the log view. */
  readonly log: LogRing
  /** Descendants seen so far, keyed by pid; the only way to find them after this Host dies. */
  readonly tracked: Map<number, ProcIdentity>
  /** Loopback ports the run announced, kept as ledger evidence. */
  readonly ports: Set<number>
  ledgerTimer: NodeJS.Timeout | null
  stopRequested: boolean
  killTimer: NodeJS.Timeout | null
  pruneTimer: NodeJS.Timeout | null
}

/** Internal view of a run whose fields advance while the child executes. */
type MutableRunSummary = { -readonly [K in keyof RunSummary]: RunSummary[K] }

/** One run detached from the table, keeping every pid a signal must still reach. */
interface UnloadTarget {
  readonly pid: number | undefined
  /** Descendants seen while the run lived, including ones in detached groups. */
  readonly members: readonly ProcIdentity[]
}

/**
 * Every process below one root, from a flat process table.
 *
 * Walks parent links rather than process groups: the whole point of the ledger
 * is that a script's children may have been spawned detached, in groups this
 * plugin never led.
 * @param rows - one process-table snapshot.
 * @param rootPid - the pid this plugin started.
 * @returns descendants in table order, root excluded.
 */
export function descendantsOf(rows: readonly ProcRow[], rootPid: number): ProcRow[] {
  const children = new Map<number, ProcRow[]>()
  for (const row of rows) {
    const siblings = children.get(row.ppid)
    if (siblings === undefined) children.set(row.ppid, [row])
    else siblings.push(row)
  }
  const found: ProcRow[] = []
  const queue = [rootPid]
  const seen = new Set<number>([rootPid])
  while (queue.length > 0) {
    const pid = queue.shift() as number
    for (const child of children.get(pid) ?? []) {
      if (seen.has(child.pid)) continue
      seen.add(child.pid)
      found.push(child)
      queue.push(child.pid)
    }
  }
  return found
}

/** Every pid one unload target covers, excluding this process and its parent. */
function unloadPids(targets: readonly UnloadTarget[]): number[] {
  const pids = new Set<number>()
  for (const target of targets) {
    if (target.pid !== undefined && target.pid > 1) pids.add(target.pid)
    for (const member of target.members) if (member.pid > 1) pids.add(member.pid)
  }
  pids.delete(process.pid)
  pids.delete(process.ppid)
  return [...pids]
}

/** The port of one loopback URL, or `null` when it names none. */
function portOf(url: string): number | null {
  const match = /:(\d{1,5})(?:\/|$)/u.exec(url)
  if (match === null) return null
  const port = Number(match[1])
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null
}

/** Why a launch was refused; the route maps each code to its own status. */
export type SpawnFailureCode = 'busy' | 'missing-binary' | 'failed'

/** Error a route maps to a `too-many-runs` or `spawn-failed` answer. */
export class SpawnFailure extends Error {
  override readonly name = 'SpawnFailure'

  /**
   * @param code - the refusal category.
   * @param message - human-readable reason shown to the user.
   */
  constructor(readonly code: SpawnFailureCode, message: string) {
    super(message)
  }
}

/** Manage the in-flight runs of one Host process. */
export class RunManager {
  private readonly runs = new Map<string, RunRecord>()
  private sequence = 0
  private disposed = false

  /**
   * @param config - validated plugin configuration.
   * @param spawnImpl - process launcher, injectable so tests need no real child.
   * @param options - optional ledger and probe; without them nothing is persisted.
   */
  constructor(
    private readonly config: RunScriptsConfig,
    private readonly spawnImpl: typeof spawn = spawn,
    private readonly options: RunManagerOptions = {},
  ) {}

  /** Every run still in memory, running first, then by start time descending. */
  list(): RunSummary[] {
    return [...this.runs.values()]
      .map(record => ({ ...record.summary }))
      .sort((left, right) => {
        if (left.status === 'running' && right.status !== 'running') return -1
        if (right.status === 'running' && left.status !== 'running') return 1
        return right.startedAt - left.startedAt
      })
  }

  /** One run by id. */
  get(id: string): RunSummary | undefined {
    const record = this.runs.get(id)
    return record === undefined ? undefined : { ...record.summary }
  }

  /**
   * The retained output of one run, with everything the log view renders.
   * @param id - run identity.
   * @returns the log, or `undefined` when the run is no longer tracked.
   */
  log(id: string): RunLog | undefined {
    const record = this.runs.get(id)
    if (record === undefined) return undefined
    const { summary } = record
    return {
      id: summary.id,
      command: summary.command,
      repoName: summary.repoName,
      repoRelPath: summary.repoRelPath,
      packageRelPath: summary.packageRelPath,
      script: summary.script,
      status: summary.status,
      exitCode: summary.exitCode,
      lines: record.log.lines(),
      truncated: record.log.truncated,
      total: record.log.total,
    }
  }

  /** Number of runs currently executing. */
  get activeCount(): number {
    let total = 0
    for (const record of this.runs.values()) if (record.summary.status === 'running') total += 1
    return total
  }

  /** Pids of every run still executing, so the leftover sweep can protect them. */
  activePids(): number[] {
    const pids: number[] = []
    for (const record of this.runs.values()) {
      if (record.summary.status !== 'running') continue
      if (record.rootPid !== null) pids.push(record.rootPid)
      for (const identity of record.tracked.values()) pids.push(identity.pid)
    }
    return pids
  }

  /** The already-running launch of the same package command, when there is one. */
  findActive(dir: string, script: string): RunSummary | undefined {
    for (const record of this.runs.values()) {
      if (record.summary.status !== 'running') continue
      if (record.summary.script !== script) continue
      if (record.dir === dir) return { ...record.summary }
    }
    return undefined
  }

  /**
   * Launch one script.
   * @param request - validated launch target.
   * @returns the new run's summary, or the running duplicate.
   * @throws {SpawnFailure} when the package manager binary or the child cannot start.
   */
  start(request: StartRunRequest): RunSummary {
    if (this.disposed) throw new SpawnFailure('failed', 'this plugin was unloaded')
    const duplicate = this.findActive(request.dir, request.script)
    if (duplicate !== undefined) return duplicate
    if (this.activeCount >= this.config.maxConcurrentRuns) {
      throw new SpawnFailure('busy', `at most ${this.config.maxConcurrentRuns} scripts can run at the same time`)
    }
    const binary = resolveBinary(request.packageManager, process.env.PATH)
    if (binary === null) {
      throw new SpawnFailure(
        'missing-binary',
        `${request.packageManager} was not found on PATH; set the plugin's packageManager option or add it to PATH`,
      )
    }
    this.sequence += 1
    const id = `run-${Date.now().toString(36)}-${this.sequence.toString(36)}`
    const summary: MutableRunSummary = {
      id,
      repoName: request.repoName,
      repoRelPath: request.repoRelPath,
      packageRelPath: request.packageRelPath,
      packageName: request.packageName,
      script: request.script,
      command: `${request.packageManager} run ${request.script}`,
      status: 'running',
      exitCode: null,
      previewUrl: null,
      lastLine: null,
      outputLines: 0,
      startedAt: Date.now(),
      endedAt: null,
    }
    const record: RunRecord = {
      dir: request.dir,
      repoName: request.repoName,
      repoRelPath: request.repoRelPath,
      packageRelPath: request.packageRelPath,
      packageManager: request.packageManager,
      summary,
      child: null,
      rootPid: null,
      parser: new OutputParser(),
      log: new LogRing(this.config.logLines),
      tracked: new Map(),
      ports: new Set(),
      ledgerTimer: null,
      stopRequested: false,
      killTimer: null,
      pruneTimer: null,
    }
    this.runs.set(id, record)
    let child: ChildProcess
    try {
      child = this.spawnImpl(binary, ['run', request.script], {
        cwd: request.dir,
        env: childEnv(),
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (error) {
      this.runs.delete(id)
      throw new SpawnFailure('failed', error instanceof Error ? error.message : String(error))
    }
    record.child = child
    record.rootPid = child.pid ?? null
    this.startLedger(record)
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => { this.consume(record, chunk, 'stdout') })
    child.stderr?.on('data', (chunk: string) => { this.consume(record, chunk, 'stderr') })
    child.once('error', (error: Error) => {
      record.summary.lastLine = error.message
      record.log.push('stderr', error.message)
      record.summary.outputLines = record.log.total
      this.finish(record, 'failed', null)
    })
    child.once('close', (code: number | null, signal: NodeJS.Signals | null) => {
      const status: RunStatus = record.stopRequested
        ? 'stopped'
        : code === 0 ? 'success' : 'failed'
      if (signal !== null && record.summary.lastLine === null) record.summary.lastLine = `terminated by ${signal}`
      this.finish(record, status, code)
    })
    return { ...summary }
  }

/** Apply one output chunk to a record. */
  private consume(record: RunRecord, chunk: string, stream: LogStream): void {
    const lines = record.parser.push(chunk, stream)
    for (const line of lines) record.log.push(stream, line)
    const last = lines[lines.length - 1]
    if (last !== undefined) record.summary.lastLine = last
    record.summary.outputLines = record.log.total
    if (record.parser.previewUrl !== null) {
      record.summary.previewUrl = record.parser.previewUrl
      const port = portOf(record.parser.previewUrl)
      if (port !== null) record.ports.add(port)
    }
  }

  /** Mark a run terminal and schedule its removal. */
  private finish(record: RunRecord, status: RunStatus, code: number | null): void {
    if (record.summary.status !== 'running') return
    record.summary.status = status
    record.summary.exitCode = code
    record.summary.endedAt = Date.now()
    record.child = null
    this.stopLedger(record)
    void this.persist(record)
    // The direct child exiting does not mean the process group is empty: a
    // script that traps SIGTERM leaves its own children running, and only the
    // escalation timer can still reach them. It is kept for a stop request.
    if (!record.stopRequested) {
      if (record.killTimer !== null) clearTimeout(record.killTimer)
      record.killTimer = null
    }
    // A failure is the one result a user needs to read afterwards, so it outlives
    // the success and stop records that only fill the card for a moment.
    const seconds = status === 'failed' ? this.config.retainFailedSeconds : this.config.retainFinishedSeconds
    const lifetime = Math.max(0, seconds) * 1000
    const timer = setTimeout(() => {
      this.runs.delete(record.summary.id)
      this.enforceRetention()
    }, lifetime)
    timer.unref?.()
    record.pruneTimer = timer
  }

  /**
   * Keep at most `maxRetainedRuns` finished runs, dropping the least useful first.
   *
   * A failure is what a user comes back to read, and its retention window is the
   * long one, so the count bound must not quietly outrank it: successes and stops
   * go before any failure, and only then by age.
   */
  private enforceRetention(): void {
    const rank = (record: RunRecord): number => (record.summary.status === 'failed' ? 1 : 0)
    const finished = [...this.runs.values()]
      .filter(record => record.summary.status !== 'running')
      .sort((left, right) => {
        if (rank(left) !== rank(right)) return rank(left) - rank(right)
        return left.summary.startedAt - right.summary.startedAt
      })
    const excess = finished.length - this.config.maxRetainedRuns
    for (let index = 0; index < excess; index += 1) {
      const record = finished[index]
      if (record === undefined) break
      if (record.pruneTimer !== null) clearTimeout(record.pruneTimer)
      this.runs.delete(record.summary.id)
    }
  }

  /**
   * Ask one run to stop; the run stays visible until its process exits.
   * @param id - run identity.
   * @returns the run's summary, or `undefined` when it is unknown.
   */
  stop(id: string): RunSummary | undefined {
    const record = this.runs.get(id)
    if (record === undefined) return undefined
    if (record.summary.status !== 'running' || record.child === null) return { ...record.summary }
    record.stopRequested = true
    const child = record.child
    const pid = child.pid
    if (process.platform === 'win32') {
      if (pid !== undefined) {
        try {
          this.spawnImpl('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
            .once('error', () => {})
        } catch {
          /* the exit handler still settles the run */
        }
      }
    } else if (pid !== undefined) {
      try {
        process.kill(-pid, 'SIGTERM')
      } catch {
        try {
          child.kill('SIGTERM')
        } catch {
          /* already gone */
        }
      }
      const killTimer = setTimeout(() => {
        try {
          process.kill(-pid, 'SIGKILL')
        } catch {
          /* already gone */
        }
      }, STOP_GRACE_MS)
      killTimer.unref?.()
      record.killTimer = killTimer
    }
    return { ...record.summary }
  }

  /**
   * Forget one run, stopping it first when it is still executing.
   * @param id - run identity.
   * @returns true when a run was removed.
   */
  close(id: string): boolean {
    const record = this.runs.get(id)
    if (record === undefined) return false
    const wasRunning = record.summary.status === 'running'
    if (wasRunning) this.stop(id)
    if (record.pruneTimer !== null) clearTimeout(record.pruneTimer)
    // A run we just asked to stop keeps its SIGKILL escalation: the record is
    // about to leave the table, so nothing else could escalate a child that
    // ignores SIGTERM, and `dispose()` would not find it either.
    if (!wasRunning && record.killTimer !== null) clearTimeout(record.killTimer)
    record.pruneTimer = null
    this.runs.delete(id)
    return true
  }

  /**
   * Stop and forget every executing run.
   *
   * Terminal runs stay: their output is the record of what went wrong, and the
   * card's close button must not take that away.
   * @returns how many runs were executing.
   */
  closeAll(): number {
    let stopped = 0
    for (const record of [...this.runs.values()]) {
      if (record.summary.status !== 'running') continue
      this.close(record.summary.id)
      stopped += 1
    }
    return stopped
  }

  /**
   * Start the descendant snapshot loop.
   *
   * A script that spawns its workers `detached` puts them outside this run's
   * process group, so the ledger records them while they are still reachable
   * from the root. Nothing is written without a ledger.
   */
  private startLedger(record: RunRecord): void {
    if (this.options.ledger === undefined) return
    void this.persist(record)
    if (this.options.probe === undefined) return
    const tick = (): void => { void this.snapshot(record) }
    const timer = setInterval(tick, LEDGER_SNAPSHOT_MS)
    timer.unref?.()
    record.ledgerTimer = timer
  }

  /** Stop the snapshot loop for one run. */
  private stopLedger(record: RunRecord): void {
    if (record.ledgerTimer === null) return
    clearInterval(record.ledgerTimer)
    record.ledgerTimer = null
  }

  /** Read the process table once and fold any new descendants into the record. */
  private async snapshot(record: RunRecord): Promise<void> {
    const probe = this.options.probe
    const root = record.rootPid
    if (probe === undefined || root === null) return
    if (record.summary.status !== 'running') return
    let rows: ProcRow[] | null
    try {
      rows = await probe.table()
    } catch {
      return
    }
    if (rows === null) return
    let changed = false
    for (const row of descendantsOf(rows, root)) {
      if (record.tracked.has(row.pid)) continue
      let cwd: string | null = null
      try {
        cwd = await probe.cwdOf(row.pid)
      } catch {
        cwd = null
      }
      record.tracked.set(row.pid, { pid: row.pid, pgid: row.pgid, command: row.command, cwd })
      changed = true
    }
    if (changed) await this.persist(record)
  }

  /** Write one run's current identity to the ledger, ignoring storage failures. */
  private async persist(record: RunRecord): Promise<void> {
    const ledger = this.options.ledger
    if (ledger === undefined) return
    const entry: RunLedgerEntry = {
      version: 1,
      id: record.summary.id,
      bootId: this.options.bootId ?? '',
      hostPid: process.pid,
      dir: record.dir,
      repoName: record.repoName,
      repoRelPath: record.repoRelPath,
      packageRelPath: record.packageRelPath,
      script: record.summary.script,
      packageManager: record.packageManager,
      startedAt: record.summary.startedAt,
      endedAt: record.summary.endedAt,
      root: {
        pid: record.rootPid ?? 0,
        pgid: record.rootPid,
        command: `${record.packageManager} run ${record.summary.script}`,
        cwd: record.dir,
      },
      tracked: [...record.tracked.values()],
      ports: [...record.ports],
      updatedAt: Date.now(),
      dismissedAt: null,
    }
    try {
      await ledger.write(entry)
    } catch {
      /* a ledger that cannot be written must not fail the run itself */
    }
  }

  /** Signal every run without waiting, for the process exit path. */
  disposeSync(): void {
    for (const target of this.collectForUnload()) this.signalTarget(target, 'SIGTERM')
  }

  /**
   * Stop and forget every run, giving a script time to cascade its own cleanup.
   *
   * A plain `SIGKILL` here is what used to strand the children of a script that
   * spawns them detached: the script's own trap never ran, so its grandchildren
   * survived in process groups this plugin does not own. Sending `SIGTERM`
   * first, waiting for every pid — root and tracked descendants alike — and
   * then escalating to `SIGKILL` keeps that cascade and leaves nothing behind.
   * @returns nothing; the table is already empty when this resolves.
   */
  async dispose(): Promise<void> {
    const targets = this.collectForUnload()
    if (targets.length === 0) return
    for (const target of targets) this.signalTarget(target, 'SIGTERM')
    await this.waitGone(unloadPids(targets), DISPOSE_GRACE_MS)
    for (const target of targets) this.signalTarget(target, 'SIGKILL')
  }

  /** One run's identity, kept after the table is gone so every pid can be signalled. */
  private collectForUnload(): UnloadTarget[] {
    const targets: UnloadTarget[] = []
    for (const record of [...this.runs.values()]) {
      if (record.pruneTimer !== null) clearTimeout(record.pruneTimer)
      if (record.killTimer !== null) clearTimeout(record.killTimer)
      this.stopLedger(record)
      record.pruneTimer = null
      record.killTimer = null
      const child = record.child
      if (child === null) continue
      targets.push({ pid: child.pid, members: [...record.tracked.values()] })
      record.child = null
    }
    this.runs.clear()
    this.disposed = true
    return targets
  }

  /**
   * Signal every pid and process group one unloaded run owns, in a detached
   * group or the root's own. A dead leader does not mean an empty group, so the
   * group signal is attempted without an `alive` pre-check.
   * @param target - the run's root pid and tracked descendants.
   * @param signal - SIGTERM on the graceful pass, SIGKILL after the grace.
   */
  private signalTarget(target: UnloadTarget, signal: NodeJS.Signals): void {
    const pids = new Set<number>()
    if (target.pid !== undefined && target.pid > 1) pids.add(target.pid)
    for (const member of target.members) if (member.pid > 1) pids.add(member.pid)
    pids.delete(process.pid)
    pids.delete(process.ppid)
    if (pids.size === 0) return
    if (process.platform === 'win32') {
      if (signal !== 'SIGKILL') return
      for (const pid of pids) {
        try {
          this.spawnImpl('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
            .once('error', () => {})
        } catch {
          /* nothing left to do */
        }
      }
      return
    }
    const groups = new Set<number>()
    if (target.pid !== undefined && target.pid > 1) groups.add(target.pid)
    for (const member of target.members) {
      if (member.pgid !== null && member.pgid > 1 && member.pgid === member.pid) groups.add(member.pgid)
    }
    const signalledGroups = new Set<number>()
    for (const group of groups) {
      try {
        process.kill(-group, signal)
        signalledGroups.add(group)
      } catch {
        /* group already gone */
      }
    }
    for (const pid of pids) {
      if (pid === target.pid && signalledGroups.has(pid)) continue
      const member = target.members.find(candidate => candidate.pid === pid)
      if (member !== undefined && member.pgid !== null && signalledGroups.has(member.pgid)) continue
      try {
        process.kill(pid, signal)
      } catch {
        /* already gone */
      }
    }
  }

  /** Wait until every pid is gone, or the deadline passes. */
  private async waitGone(pids: readonly number[], timeoutMs: number): Promise<void> {
    if (pids.length === 0) return
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const anythingLeft = pids.some((pid) => {
        try {
          process.kill(pid, 0)
          return true
        } catch {
          return false
        }
      })
      if (!anythingLeft) return
      await new Promise<void>((resolve) => { setTimeout(resolve, 100) })
    }
  }
}
