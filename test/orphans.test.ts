/**
 * Leftover-process detection: what counts as an orphan, and what may be killed.
 *
 * Every case here is a decision this feature could get catastrophically wrong —
 * reaping a second Harness window's server, or killing a pid that was reused —
 * so each rule is asserted against a fake process table that the test controls.
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { ProcRow, RunLedgerEntry } from '../src/protocol.ts'
import { parsePsTable, type ProcProbe } from '../src/proc.ts'
import { classify, reap, type ClassifyContext } from '../src/orphans.ts'
import { openLedger } from '../src/ledger.ts'
import { removeDirectory, tempDirectory } from './helpers.ts'

/** A process the fake table knows about. */
interface FakeProcess {
  ppid: number
  command: string
  cwd: string | null
}

/** A probe over a mutable fake table, recording every signal it was asked to send. */
function fakeProbe(processes: Map<number, FakeProcess>): ProcProbe & {
  readonly signals: { pid: number; signal: string }[]
} {
  const signals: { pid: number; signal: string }[] = []
  const alive = new Set(processes.keys())
  return {
    signals,
    async table() {
      const rows: ProcRow[] = []
      for (const [pid, entry] of processes) {
        if (!alive.has(pid)) continue
        rows.push({ pid, ppid: entry.ppid, pgid: pid, command: entry.command })
      }
      return rows
    },
    async cwdOf(pid) {
      return alive.has(pid) ? processes.get(pid)?.cwd ?? null : null
    },
    isAlive(pid) {
      return alive.has(pid)
    },
    signal(pid, signal) {
      signals.push({ pid, signal })
      // A SIGKILL is what actually ends a process; SIGTERM is only a request.
      if (signal === 'SIGKILL') alive.delete(pid)
      return true
    },
    async listeners() {
      return []
    },
  }
}

/** One ledger record for a script that spawned one detached worker. */
function entryOf(overrides: Partial<RunLedgerEntry> = {}): RunLedgerEntry {
  const base: RunLedgerEntry = {
    version: 1,
    id: 'run-a',
    bootId: 'boot-old',
    hostPid: 800,
    dir: '/work/app',
    repoName: 'app',
    repoRelPath: 'app',
    packageRelPath: '',
    script: 'dev',
    packageManager: 'pnpm',
    startedAt: Date.now() - 1000,
    endedAt: null,
    root: { pid: 900, pgid: 900, command: 'pnpm run dev', cwd: '/work/app' },
    tracked: [{ pid: 901, pgid: 901, command: 'node scripts/dev-loca.mjs dev', cwd: '/work/app' }],
    ports: [5177],
    updatedAt: Date.now(),
    dismissedAt: null,
  }
  return { ...base, ...overrides }
}

/** This Host's view: a different pid and a fresh boot. */
function contextOf(overrides: Partial<ClassifyContext> = {}): ClassifyContext {
  return {
    hostPid: 500,
    bootId: 'boot-new',
    activeRunIds: [],
    activePids: new Set<number>(),
    ...overrides,
  }
}

describe('parsePsTable', () => {
  test('splits three numbers from the command that follows', () => {
    const rows = parsePsTable(' 900  100  900 pnpm run dev:loca:dev\n901 900 901 node scripts/dev-loca.mjs dev\n')
    assert.equal(rows.length, 2)
    assert.deepEqual(rows[1], { pid: 901, ppid: 900, pgid: 901, command: 'node scripts/dev-loca.mjs dev' })
  })

  test('skips a line it cannot read', () => {
    assert.deepEqual(parsePsTable('garbage\n'), [])
  })
})

describe('classify', () => {
  test('reports a run whose Host died as an orphan', async () => {
    const probe = fakeProbe(new Map([
      [901, { ppid: 1, command: 'node scripts/dev-loca.mjs dev', cwd: '/work/app' }],
    ]))
    const [found] = await classify([entryOf()], probe, contextOf())
    assert.equal(found?.state, 'orphan')
    assert.equal(found?.verified, true)
    assert.equal(found?.hostAlive, false)
    assert.deepEqual(found?.ports, [5177])
  })

  test('ignores a run another live Host still owns', async () => {
    const probe = fakeProbe(new Map([[800, { ppid: 1, command: 'dsh', cwd: '/' }]]))
    const found = await classify([entryOf()], probe, contextOf())
    assert.deepEqual(found, [], 'another window keeps its own processes')
  })

  test('reports this Host`s earlier load as a reload leftover', async () => {
    const probe = fakeProbe(new Map([
      [500, { ppid: 1, command: 'dsh', cwd: '/' }],
      [901, { ppid: 1, command: 'node scripts/dev-loca.mjs dev', cwd: '/work/app' }],
    ]))
    const found = await classify(
      [entryOf({ hostPid: 500, root: { pid: 500, pgid: 500, command: 'pnpm run dev', cwd: '/work/app' } })],
      probe,
      contextOf(),
    )
    assert.equal(found[0]?.state, 'reload-leftover')
  })

  test('never lists a run this Host still supervises', async () => {
    const probe = fakeProbe(new Map([
      [500, { ppid: 1, command: 'dsh', cwd: '/' }],
      [901, { ppid: 1, command: 'node scripts/dev-loca.mjs dev', cwd: '/work/app' }],
    ]))
    const found = await classify(
      [entryOf({ hostPid: 500 })],
      probe,
      contextOf({ activeRunIds: ['run-a'] }),
    )
    assert.deepEqual(found, [])
  })

  test('refuses a pid whose command changed, as reused', async () => {
    const probe = fakeProbe(new Map([
      [901, { ppid: 1, command: 'node something-else.js', cwd: '/work/app' }],
    ]))
    const [found] = await classify([entryOf()], probe, contextOf())
    assert.equal(found?.state, 'stale')
    assert.equal(found?.verified, false)
    assert.equal(found?.blocked, 'identity-mismatch')
  })

  test('reports a record whose processes are gone as stale', async () => {
    const probe = fakeProbe(new Map())
    const [found] = await classify([entryOf()], probe, contextOf())
    assert.equal(found?.state, 'stale')
    assert.equal(found?.blocked, 'nothing-left')
  })

  test('drops an entry the user hid', async () => {
    const probe = fakeProbe(new Map([[901, { ppid: 1, command: 'node scripts/dev-loca.mjs dev', cwd: '/work/app' }]]))
    const found = await classify([entryOf({ dismissedAt: Date.now() })], probe, contextOf())
    assert.deepEqual(found, [])
  })
})

describe('reap', () => {
  test('sends nothing when the processes could not be verified', async () => {
    const probe = fakeProbe(new Map([[901, { ppid: 1, command: 'node unknown.js', cwd: '/work/app' }]]))
    const [found] = await classify([entryOf()], probe, contextOf())
    const outcome = await reap(found!, probe, 10)
    assert.equal(outcome.ok, false)
    assert.deepEqual(probe.signals, [])
  })

  test('terminates, then kills what ignored it', async () => {
    const probe = fakeProbe(new Map([[901, { ppid: 1, command: 'node scripts/dev-loca.mjs dev', cwd: '/work/app' }]]))
    const [found] = await classify([entryOf()], probe, contextOf())
    const outcome = await reap(found!, probe, 50)
    assert.equal(outcome.ok, true)
    assert.deepEqual(probe.signals.map(signal => signal.signal), ['SIGTERM', 'SIGKILL'])
    assert.deepEqual(outcome.ok ? outcome.killed : [], [901])
  })

  test('never signals this Host or its parent', async () => {
    // A corrupt or hostile record that claims the Host itself is still dropped.
    const probe = fakeProbe(new Map([
      [process.pid, { ppid: 1, command: 'pnpm run dev', cwd: '/work/app' }],
      [process.ppid, { ppid: 1, command: 'dsh', cwd: '/work/app' }],
    ]))
    const hostile = entryOf({
      hostPid: 800,
      root: { pid: process.pid, pgid: process.pid, command: 'pnpm run dev', cwd: '/work/app' },
      tracked: [{ pid: process.ppid, pgid: process.ppid, command: 'dsh', cwd: '/work/app' }],
    })
    const [found] = await classify([hostile], probe, contextOf())
    assert.deepEqual(found?.pids, [], 'the Host protects itself')
    await reap(found!, probe, 10)
    assert.deepEqual(probe.signals, [])
  })
})

describe('ledger', () => {
  test('round-trips one record and prunes an old one', async () => {
    const directory = await tempDirectory()
    try {
      const ledger = openLedger(directory)
      const fresh = entryOf({ id: 'run-fresh' })
      const old = entryOf({ id: 'run-old', startedAt: Date.now() - 10_000, updatedAt: Date.now() - 10_000 })
      await ledger.write(fresh)
      await ledger.write(old)

      const all = await ledger.readAll()
      assert.deepEqual(all.map(entry => entry.id).sort(), ['run-fresh', 'run-old'])
      assert.equal((await ledger.read('run-fresh'))?.script, 'dev')

      const removed = await ledger.prune(1000)
      assert.equal(removed, 1)
      assert.deepEqual((await ledger.readAll()).map(entry => entry.id), ['run-fresh'])
    } finally {
      await removeDirectory(directory)
    }
  })

  test('drops a record written by a different format', async () => {
    const directory = await tempDirectory()
    try {
      const ledger = openLedger(directory)
      await ledger.write({ ...entryOf(), version: 2 as unknown as 1 })
      assert.deepEqual(await ledger.readAll(), [])
    } finally {
      await removeDirectory(directory)
    }
  })
})
