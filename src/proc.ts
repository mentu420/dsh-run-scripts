/**
 * The OS process table, and the only two signals this plugin may send.
 *
 * Everything here is read-only except `signal`. Scripts are spawned detached,
 * so a script's own workers can end up in process groups this plugin does not
 * lead: the ledger records their identity, and these probes check it again
 * before anything is killed. Every command is an argument array, never a shell
 * string, and every one of them is abandoned at a deadline.
 */
import { execFile } from 'node:child_process'
import type { ProcRow } from './protocol.ts'

/** How long one system command may take before it is abandoned. */
const COMMAND_TIMEOUT_MS = 3000

/** Largest command output accepted, in bytes. */
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024

/** What the rest of the plugin needs from the operating system. */
export interface ProcProbe {
  /** One process-table snapshot, or `null` when this platform cannot give one. */
  table(): Promise<ProcRow[] | null>
  /** Working directory of one process, when the platform reports it. */
  cwdOf(pid: number): Promise<string | null>
  /** Whether one pid is still there. */
  isAlive(pid: number): boolean
  /** Send one signal; `false` when the pid was already gone. */
  signal(pid: number, signal: 'SIGTERM' | 'SIGKILL'): boolean
  /** Pids listening on one TCP port; evidence for the panel, never a reap target. */
  listeners(port: number): Promise<number[]>
}

/** Command runner, injected so tests need no real process table. */
export type CommandRunner = (file: string, args: readonly string[]) => Promise<string | null>

/** Run one command and answer its stdout, or `null` when it failed. */
export const runCommand: CommandRunner = (file, args) => new Promise((resolve) => {
  try {
    execFile(
      file,
      [...args],
      { timeout: COMMAND_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES },
      (error, stdout) => {
        resolve(error === null ? stdout : null)
      },
    )
  } catch {
    // A sandboxed Host refuses to spawn `ps` at all: `execFile` throws instead
    // of reporting through its callback, and a throwing probe would take the
    // route down with it.
    resolve(null)
  }
})

/**
 * Parse the flat table `ps -axo pid=,ppid=,pgid=,command=` prints.
 *
 * The `=` suffix suppresses the header, so every line is data: three numbers,
 * then the command line, which itself contains spaces.
 * @param text - raw stdout.
 * @returns one row per process, skipping anything unparseable.
 */
export function parsePsTable(text: string): ProcRow[] {
  const rows: ProcRow[] = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    const match = /^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/u.exec(trimmed)
    if (match === null) continue
    const pid = Number(match[1] ?? '')
    const ppid = Number(match[2] ?? '')
    const pgid = Number(match[3] ?? '')
    if (!Number.isSafeInteger(pid) || pid <= 0) continue
    if (!Number.isSafeInteger(ppid) || ppid < 0) continue
    rows.push({
      pid,
      ppid,
      pgid: Number.isSafeInteger(pgid) ? pgid : null,
      command: match[4] ?? '',
    })
  }
  return rows
}

/** Parse the `p` (pid) lines `lsof -Fp` prints. */
function parseLsofPids(text: string): number[] {
  const found: number[] = []
  for (const line of text.split('\n')) {
    if (!line.startsWith('p')) continue
    const pid = Number(line.slice(1).trim())
    if (Number.isSafeInteger(pid) && pid > 0 && !found.includes(pid)) found.push(pid)
  }
  return found
}

/** Parse the `n` line `lsof -a -p <pid> -d cwd -Fn` prints. */
function parseLsofPath(text: string): string | null {
  for (const line of text.split('\n')) {
    if (line.startsWith('n') && line.length > 1) return line.slice(1).trim()
  }
  return null
}

/** A probe backed by `ps` and `lsof`. */
export function createProcProbe(run: CommandRunner = runCommand): ProcProbe {
  return {
    async table() {
      if (process.platform === 'win32') return null
      for (const args of [['-axo', 'pid=,ppid=,pgid=,command='], ['-Ao', 'pid=,ppid=,pgid=,command=']]) {
        const output = await run('ps', args)
        if (output === null) continue
        const rows = parsePsTable(output)
        if (rows.length > 0) return rows
      }
      return null
    },

    async cwdOf(pid) {
      if (process.platform === 'win32' || pid <= 1) return null
      const output = await run('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])
      return output === null ? null : parseLsofPath(output)
    },

    isAlive(pid) {
      if (pid <= 1) return false
      try {
        process.kill(pid, 0)
        return true
      } catch (error) {
        // EPERM still means "there, but owned by someone else".
        return (error as NodeJS.ErrnoException).code === 'EPERM'
      }
    },

    signal(pid, signal) {
      if (pid <= 1) return false
      try {
        process.kill(pid, signal)
        return true
      } catch {
        return false
      }
    },

    async listeners(port) {
      if (process.platform === 'win32' || port <= 0) return []
      const output = await run('lsof', ['-nP', `-iTCP:${String(port)}`, '-sTCP:LISTEN', '-Fp'])
      return output === null ? [] : parseLsofPids(output)
    },
  }
}

/** The probe the plugin uses in production. */
export function systemProcProbe(): ProcProbe {
  return createProcProbe()
}
