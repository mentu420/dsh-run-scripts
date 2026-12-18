/**
 * Recognising what a previous Host left running, and reaping it on request.
 *
 * The judgement here is deliberately conservative. A record whose Host process
 * is still alive is never a leftover: two Harness windows can hold a test server
 * and a production server at the same time, and reaping one from the other would
 * be exactly the outage this feature exists to prevent. Every process is also
 * re-verified against its recorded command line and directory before it is
 * signalled, because a pid can be reused between the crash and this read.
 */
import type {
  OrphanList, OrphanPid, OrphanState, OrphanSummary, PortAdvisory, ProcIdentity, ProcRow,
  ReapOutcome, RunLedgerEntry,
} from './protocol.ts'
import type { ProcProbe } from './proc.ts'
import type { LedgerStore } from './ledger.ts'

/** What the sweeper needs to know about the Host doing the sweeping. */
export interface ClassifyContext {
  /** This Host's pid. */
  readonly hostPid: number
  /** Identity of this plugin load. */
  readonly bootId: string
  /** Runs this Host still supervises, which are never leftovers. */
  readonly activeRunIds: readonly string[]
  /** Pids this Host still supervises, protected even when a record is stale. */
  readonly activePids: ReadonlySet<number>
}

/** Poll step while waiting for a signalled process to disappear. */
const EXIT_POLL_MS = 100

/**
 * One process table snapshot, keyed by pid.
 * @param probe - the OS probe.
 * @returns the table, or an empty map when the platform cannot give one.
 */
async function tableOf(probe: ProcProbe): Promise<Map<number, ProcRow>> {
  const byPid = new Map<number, ProcRow>()
  let rows: ProcRow[] | null
  try {
    rows = await probe.table()
  } catch {
    rows = null
  }
  if (rows === null) return byPid
  for (const row of rows) byPid.set(row.pid, row)
  return byPid
}

/**
 * Decide whether one recorded process is still the process that was recorded.
 *
 * The command line is the strong check; when the platform cannot report a table
 * (no `ps`), the working directory is accepted instead, but only when the ledger
 * has one. Two processes sharing a pid, a directory and a command is not a
 * plausible accident.
 * @param identity - what the ledger wrote down.
 * @param row - the live row, when the table was readable.
 * @param cwd - the live directory, when it could be read.
 * @returns whether this is the same process.
 */
function sameProcess(identity: ProcIdentity, row: ProcRow | undefined, cwd: string | null): boolean {
  if (identity.pid <= 1) return false
  if (row !== undefined) {
    if (row.command !== identity.command) return false
    if (identity.cwd !== null && cwd !== null && cwd !== identity.cwd) return false
    return true
  }
  return identity.cwd !== null && cwd !== null && cwd === identity.cwd
}

/**
 * List every leftover run this Host should show.
 *
 * Records owned by another live Host are dropped entirely rather than shown as
 * unactionable: they are not leftovers, and listing them would suggest otherwise.
 * @param entries - every record in the ledger.
 * @param probe - the OS probe.
 * @param ctx - this Host's identity and live runs.
 * @returns leftover runs, most recent first.
 */
export async function classify(
  entries: readonly RunLedgerEntry[],
  probe: ProcProbe,
  ctx: ClassifyContext,
): Promise<OrphanSummary[]> {
  const byPid = await tableOf(probe)
  const found: OrphanSummary[] = []
  for (const entry of entries) {
    if (ctx.activeRunIds.includes(entry.id)) continue
    if (entry.dismissedAt !== null) continue
    const hostAlive = probe.isAlive(entry.hostPid)
    let state: OrphanState
    if (!hostAlive) state = 'orphan'
    else if (entry.hostPid === ctx.hostPid) state = entry.bootId === ctx.bootId ? 'orphan' : 'reload-leftover'
    // A record whose Host is another live Harness belongs to that window.
    else continue
    const pids = await describePids(entry, probe, ctx, byPid)
    const alive = pids.filter(pid => pid.alive)
    const verified = alive.length > 0 && alive.every(pid => pid.verified)
    let blocked: string | null = null
    if (alive.length === 0) {
      state = 'stale'
      blocked = 'nothing-left'
    } else if (!verified) {
      state = 'stale'
      blocked = 'identity-mismatch'
    }
    found.push({
      id: entry.id,
      state,
      verified,
      repoName: entry.repoName,
      repoRelPath: entry.repoRelPath,
      packageRelPath: entry.packageRelPath,
      script: entry.script,
      dir: entry.dir,
      startedAt: entry.startedAt,
      endedAt: entry.endedAt,
      hostPid: entry.hostPid,
      hostAlive,
      ports: entry.ports,
      pids,
      blocked,
    })
  }
  found.sort((left, right) => right.startedAt - left.startedAt)
  return found
}

/** Describe every process one record claims, dropping the ones this Host owns. */
async function describePids(
  entry: RunLedgerEntry,
  probe: ProcProbe,
  ctx: ClassifyContext,
  byPid: Map<number, ProcRow>,
): Promise<OrphanPid[]> {
  const described: OrphanPid[] = []
  const seen = new Set<number>()
  for (const identity of [entry.root, ...entry.tracked]) {
    if (seen.has(identity.pid)) continue
    seen.add(identity.pid)
    // This Host's own process, its parent, and anything it still supervises.
    if (identity.pid <= 1) continue
    if (identity.pid === ctx.hostPid || identity.pid === process.pid || identity.pid === process.ppid) continue
    if (ctx.activePids.has(identity.pid)) continue
    const alive = probe.isAlive(identity.pid)
    let cwd: string | null = null
    if (alive) {
      try {
        cwd = await probe.cwdOf(identity.pid)
      } catch {
        cwd = null
      }
    }
    described.push({
      pid: identity.pid,
      pgid: identity.pgid,
      command: identity.command,
      cwd: identity.cwd,
      alive,
      verified: alive && sameProcess(identity, byPid.get(identity.pid), cwd),
    })
  }
  return described
}

/**
 * List what currently listens on the ports a leftover announced.
 *
 * This is evidence for the panel, not a work list: nothing here is reaped,
 * because killing whatever holds a port is exactly the guess that breaks a
 * second environment.
 * @param entries - ledger records.
 * @param probe - the OS probe.
 * @returns listeners not already described by their record.
 */
export async function advisories(
  entries: readonly RunLedgerEntry[],
  probe: ProcProbe,
): Promise<PortAdvisory[]> {
  const byPid = await tableOf(probe)
  const listed: PortAdvisory[] = []
  const seen = new Set<string>()
  for (const entry of entries) {
    const known = new Set([entry.root.pid, ...entry.tracked.map(identity => identity.pid)])
    for (const port of entry.ports) {
      let pids: number[]
      try {
        pids = await probe.listeners(port)
      } catch {
        continue
      }
      for (const pid of pids) {
        if (known.has(pid)) continue
        const key = `${String(pid)}:${String(port)}`
        if (seen.has(key)) continue
        seen.add(key)
        let cwd: string | null = null
        try {
          cwd = await probe.cwdOf(pid)
        } catch {
          cwd = null
        }
        listed.push({ pid, port, command: byPid.get(pid)?.command ?? '', cwd })
      }
    }
  }
  return listed
}

/** Gather both halves of the panel's leftover view in one read. */
export async function sweep(
  entries: readonly RunLedgerEntry[],
  probe: ProcProbe,
  ctx: ClassifyContext,
): Promise<OrphanList> {
  const orphans = await classify(entries, probe, ctx)
  // Only the orphans' own ports are checked: a port held by another Harness
  // window is that window's business, and listing it would invite the user to
  // kill a server this Host deliberately does not manage.
  const listed = new Set(orphans.map(entry => entry.id))
  const visible = entries.filter(entry => listed.has(entry.id) && entry.ports.length > 0)
  const openPorts = visible.length > 0 ? await advisories(visible, probe) : []
  return { orphans, advisories: openPorts }
}

/** Wait until none of the pids is left, or the deadline passes. */
async function waitGone(probe: ProcProbe, pids: readonly number[], timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (!pids.some(pid => probe.isAlive(pid))) return
    await new Promise<void>((resolve) => { setTimeout(resolve, EXIT_POLL_MS) })
  }
}

/**
 * Stop one leftover run: SIGTERM, wait, then SIGKILL whatever is left.
 *
 * The first signal goes to every process, the script included, so a script that
 * traps SIGTERM still gets the chance to cascade its own cleanup — that cascade
 * is precisely what a direct SIGKILL destroyed.
 * @param summary - one entry returned by {@link classify}.
 * @param probe - the OS probe.
 * @param graceMs - how long SIGTERM gets before it escalates.
 * @returns what was signalled and what had to be killed.
 */
export async function reap(summary: OrphanSummary, probe: ProcProbe, graceMs: number): Promise<ReapOutcome> {
  if (!summary.verified) {
    return { id: summary.id, ok: false, code: 'orphan-refused', message: 'those processes cannot be verified as the recorded ones' }
  }
  const protectedPids = new Set<number>([process.pid, process.ppid])
  const targets = summary.pids.filter(pid => pid.alive && pid.verified
    && pid.pid > 1 && !protectedPids.has(pid.pid))
  if (targets.length === 0) return { id: summary.id, ok: true, signalled: [], killed: [] }
  // Re-check right before signalling: the table can change between the sweep and
  // the click, and a reused pid would otherwise be killed as if it were ours.
  const byPid = await tableOf(probe)
  for (const target of targets) {
    if (!probe.isAlive(target.pid)) continue
    const identity: ProcIdentity = { pid: target.pid, pgid: target.pgid, command: target.command, cwd: target.cwd }
    let cwd: string | null = null
    try {
      cwd = await probe.cwdOf(target.pid)
    } catch {
      cwd = null
    }
    if (!sameProcess(identity, byPid.get(target.pid), cwd)) {
      return { id: summary.id, ok: false, code: 'orphan-refused', message: `process ${String(target.pid)} is no longer the one that was recorded` }
    }
  }
  const live = targets.filter(target => probe.isAlive(target.pid))
  const signalled: number[] = []
  for (const target of live) if (probe.signal(target.pid, 'SIGTERM')) signalled.push(target.pid)
  await waitGone(probe, live.map(target => target.pid), Math.max(0, graceMs))
  const killed: number[] = []
  for (const target of live) {
    if (!probe.isAlive(target.pid)) continue
    if (probe.signal(target.pid, 'SIGKILL')) killed.push(target.pid)
  }
  return { id: summary.id, ok: true, signalled, killed }
}

/** Everything the leftover service reads, fixed once per plugin load. */
export interface OrphanServiceDeps {
  readonly ledger: LedgerStore
  readonly probe: ProcProbe
  readonly bootId: string
  readonly hostPid: number
  /** How long a record is kept before it is dropped as history. */
  readonly retentionMs: number
  /** Grace between SIGTERM and SIGKILL. */
  readonly graceMs: number
  /** The runs this Host still supervises. */
  readonly activeRuns: () => { readonly ids: readonly string[]; readonly pids: readonly number[] }
}

/** The leftover surface the routes expose. */
export interface OrphanServiceLike {
  list(): Promise<OrphanList>
  reap(ids: readonly string[]): Promise<ReapOutcome[]>
  dismiss(id: string): Promise<boolean>
}

/**
 * Build the leftover service over one ledger and one probe.
 *
 * The service owns no timer: a sweep runs when the panel asks for one, so an
 * idle Host does no process reading at all.
 * @param deps - ledger, probe, and this Host's identity.
 * @returns the service the routes call.
 */
export function createOrphanService(deps: OrphanServiceDeps): OrphanServiceLike {
  /** This Host's identity, refreshed on every call. */
  const context = (): ClassifyContext => {
    const active = deps.activeRuns()
    return {
      hostPid: deps.hostPid,
      bootId: deps.bootId,
      activeRunIds: active.ids,
      activePids: new Set(active.pids),
    }
  }

  /** Read the records worth looking at: history outside the window is not read at all. */
  const usable = async (): Promise<RunLedgerEntry[]> => {
    const entries = await deps.ledger.readAll()
    const cutoff = Date.now() - Math.max(0, deps.retentionMs)
    return entries.filter(entry => entry.updatedAt >= cutoff)
  }

  return {
    async list() {
      return sweep(await usable(), deps.probe, context())
    },

    async reap(ids) {
      const entries = await usable()
      const ctx = context()
      const outcomes: ReapOutcome[] = []
      for (const id of ids) {
        const entry = entries.find(candidate => candidate.id === id)
        if (entry === undefined) {
          outcomes.push({ id, ok: false, code: 'orphan-not-found', message: 'no record of that run remains' })
          continue
        }
        const [summary] = await classify([entry], deps.probe, ctx)
        if (summary === undefined) {
          outcomes.push({ id, ok: false, code: 'orphan-refused', message: 'that run belongs to a Host that is still running' })
          continue
        }
        const outcome = await reap(summary, deps.probe, deps.graceMs)
        // A record whose processes are all gone has nothing left to describe.
        // Read the table again rather than assuming: SIGTERM alone may have been
        // enough, and that shows up only as "no longer alive" here.
        if (outcome.ok && !summary.pids.some(pid => deps.probe.isAlive(pid.pid))) {
          await deps.ledger.remove(id)
        }
        outcomes.push(outcome)
      }
      return outcomes
    },

    async dismiss(id) {
      const entry = await deps.ledger.read(id)
      if (entry === null) return false
      await deps.ledger.write({ ...entry, dismissedAt: Date.now(), updatedAt: entry.updatedAt })
      return true
    },
  }
}
