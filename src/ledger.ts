/**
 * The on-disk record of every launch.
 *
 * The run table lives in memory, so a Host that is killed — or a plugin that is
 * reloaded — forgets what it started. A script that spawns its workers detached
 * then leaves them running in groups this plugin never led, and nothing can find
 * them again. This ledger is what survives: one JSON file per run, written
 * atomically, read back and re-verified by `orphans.ts` on the next load.
 *
 * One file per run rather than one index keeps concurrent launches from
 * rewriting the same document, and turns a crashed write into one lost record
 * instead of a lost ledger.
 */
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import type { RunLedgerEntry } from './protocol.ts'

/** The record format this reader understands. */
const LEDGER_VERSION = 1

/** The storage the manager and the orphan sweep share. */
export interface LedgerStore {
  /** Write one record, replacing any previous one for the same run. */
  write(entry: RunLedgerEntry): Promise<void>
  /** Read one record, or `null` when it is absent or unusable. */
  read(id: string): Promise<RunLedgerEntry | null>
  /** Every usable record, newest first. */
  readAll(): Promise<RunLedgerEntry[]>
  /** Drop one record. */
  remove(id: string): Promise<void>
  /** Drop records untouched for longer than `maxAgeMs`; answers how many went. */
  prune(maxAgeMs: number): Promise<number>
}

/**
 * Where records live: a cache directory, because losing them costs the ability
 * to identify *older* leftovers, never the ability to run anything.
 */
export function defaultLedgerDirectory(): string {
  return path.join(homedir(), '.dsh', 'cache', 'dsh-run-scripts', 'runs')
}

/** One run id as a file name: ids are generated here, but never trusted blindly. */
function fileNameOf(id: string): string {
  return `${id.replace(/[^A-Za-z0-9._-]/gu, '_')}.json`
}

/** Accept one parsed document only when it is a record this build can use. */
function asEntry(value: unknown): RunLedgerEntry | null {
  if (value === null || typeof value !== 'object') return null
  const record = value as Partial<RunLedgerEntry>
  if (record.version !== LEDGER_VERSION) return null
  if (typeof record.id !== 'string' || record.id === '') return null
  if (typeof record.startedAt !== 'number') return null
  if (record.root === undefined || record.root === null) return null
  if (typeof record.root.pid !== 'number') return null
  if (!Array.isArray(record.tracked)) return null
  return record as RunLedgerEntry
}

/** A ledger backed by one directory of JSON files. */
export function openLedger(directory: string = defaultLedgerDirectory()): LedgerStore {
  /** One file per record, written through a temporary name so a reader never sees half a document. */
  const write = async (entry: RunLedgerEntry): Promise<void> => {
    await mkdir(directory, { recursive: true })
    const target = path.join(directory, fileNameOf(entry.id))
    const temporary = `${target}.${String(process.pid)}.tmp`
    await writeFile(temporary, `${JSON.stringify(entry)}\n`, 'utf8')
    await rename(temporary, target)
  }

  /** Read one document, returning `null` for a missing, corrupt, or foreign one. */
  const read = async (id: string): Promise<RunLedgerEntry | null> => {
    let text: string
    try {
      text = await readFile(path.join(directory, fileNameOf(id)), 'utf8')
    } catch {
      return null
    }
    try {
      return asEntry(JSON.parse(text))
    } catch {
      return null
    }
  }

  /** Every usable record; a corrupt file is dropped rather than reported. */
  const readAll = async (): Promise<RunLedgerEntry[]> => {
    let names: string[]
    try {
      names = await readdir(directory)
    } catch {
      return []
    }
    const entries: RunLedgerEntry[] = []
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      let text: string
      try {
        text = await readFile(path.join(directory, name), 'utf8')
      } catch {
        continue
      }
      let entry: RunLedgerEntry | null = null
      try {
        entry = asEntry(JSON.parse(text))
      } catch {
        entry = null
      }
      if (entry === null) {
        await rm(path.join(directory, name), { force: true })
        continue
      }
      entries.push(entry)
    }
    entries.sort((left, right) => right.startedAt - left.startedAt)
    return entries
  }

  /** Drop one record; a missing file is not an error. */
  const remove = async (id: string): Promise<void> => {
    await rm(path.join(directory, fileNameOf(id)), { force: true })
  }

  /** Drop records the sweep no longer needs. */
  const prune = async (maxAgeMs: number): Promise<number> => {
    const cutoff = Date.now() - Math.max(0, maxAgeMs)
    const entries = await readAll()
    let removed = 0
    for (const entry of entries) {
      if (entry.updatedAt > cutoff) continue
      await remove(entry.id)
      removed += 1
    }
    return removed
  }

  return { write, read, readAll, remove, prune }
}
