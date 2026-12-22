/** Run supervision: real child processes through the local package manager. */
import assert from 'node:assert/strict'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { descendantsOf, resolveBinary, RunManager, SpawnFailure } from '../src/runs.ts'
import type { StartRunRequest } from '../src/runs.ts'
import type { ProcRow } from '../src/protocol.ts'
import { readFileSync } from 'node:fs'
import { systemProcProbe } from '../src/proc.ts'
import { removeDirectory, tempDirectory, testConfig, waitFor, writeFileAt, writeManifest } from './helpers.ts'

/** Whether the local machine can run `npm run` at all. */
const hasNpm = resolveBinary('npm', process.env.PATH) !== null

/** Build a launch request for one script of a temporary package. */
function request(dir: string, script: string): StartRunRequest {
  return {
    root: path.dirname(dir),
    repoName: path.basename(dir),
    repoRelPath: path.basename(dir),
    packageRelPath: '',
    packageName: 'fixture',
    dir,
    packageManager: 'npm',
    script,
  }
}

describe('resolveBinary', () => {
  test('resolves the local npm from PATH', () => {
    if (!hasNpm) return
    const resolved = resolveBinary('npm', process.env.PATH)
    assert.ok(resolved !== null)
    assert.ok(path.isAbsolute(resolved))
  })
})

describe('descendantsOf', () => {
  const row = (pid: number, ppid: number): ProcRow => ({ pid, ppid, pgid: pid, command: `p${String(pid)}` })

  test('walks parent links, including children that left their group', () => {
    // A script that spawns detached workers: 900 is the child this plugin
    // started, 901 and 902 lead their own groups, 903 hangs off 901.
    const rows = [row(900, 500), row(901, 900), row(902, 900), row(903, 901), row(500, 1)]
    assert.deepEqual(descendantsOf(rows, 900).map(entry => entry.pid), [901, 902, 903])
  })

  test('stops at a cycle instead of looping', () => {
    const rows = [row(900, 901), row(901, 900)]
    assert.deepEqual(descendantsOf(rows, 900).map(entry => entry.pid), [901])
  })
})

describe('RunManager', { skip: !hasNpm }, () => {
  let root = ''
  let manager: RunManager

  before(async () => {
    root = await tempDirectory()
    manager = new RunManager(testConfig())
  })

  after(async () => {
    manager.dispose()
    await removeDirectory(root)
  })

  test('runs a succeeding script and reports success', async () => {
    const dir = path.join(root, 'succeeds')
    await writeManifest(root, 'succeeds', { ping: 'node -e "console.log(\'pong\')"' })

    const run = manager.start(request(dir, 'ping'))
    assert.equal(run.status, 'running')
    assert.equal(run.command, 'npm run ping')

    const finished = await waitFor(() => {
      const current = manager.get(run.id)
      return current !== undefined && current.status !== 'running' ? current : undefined
    })

    assert.equal(finished.status, 'success')
    assert.equal(finished.exitCode, 0)
    assert.ok(finished.endedAt !== null)
    assert.equal(manager.list().some(entry => entry.id === run.id), true)
  })

  test('reports a failing script as failed with its exit code', async () => {
    const dir = path.join(root, 'fails')
    await writeManifest(root, 'fails', { fail: 'node -e "process.exit(3)"' })

    const run = manager.start(request(dir, 'fail'))
    const finished = await waitFor(() => {
      const current = manager.get(run.id)
      return current !== undefined && current.status !== 'running' ? current : undefined
    })

    assert.equal(finished.status, 'failed')
    assert.equal(finished.exitCode, 3)
  })

  test('detects a preview URL and stops the process', async () => {
    const dir = path.join(root, 'serves')
    await writeManifest(root, 'serves', {
      serve: 'node -e "console.log(\'http://localhost:4321\'); setInterval(() => {}, 1000)"',
    })

    const run = manager.start(request(dir, 'serve'))
    const withPreview = await waitFor(() => {
      const current = manager.get(run.id)
      return current !== undefined && current.previewUrl !== null ? current : undefined
    })
    assert.equal(withPreview.previewUrl, 'http://localhost:4321')

    const stopped = manager.stop(run.id)
    assert.equal(stopped?.status, 'running')

    const finished = await waitFor(() => {
      const current = manager.get(run.id)
      return current !== undefined && current.status !== 'running' ? current : undefined
    })
    assert.equal(finished.status, 'stopped')
  })

  test('returns the running duplicate instead of launching twice', async () => {
    const dir = path.join(root, 'duplicate')
    await writeManifest(root, 'duplicate', { serve: 'node -e "setInterval(() => {}, 1000)"' })

    const first = manager.start(request(dir, 'serve'))
    const second = manager.start(request(dir, 'serve'))

    assert.equal(second.id, first.id)
    manager.close(first.id)
  })

  test('refuses beyond the concurrency bound', async () => {
    const bounded = new RunManager(testConfig({ maxConcurrentRuns: 1 }))
    const first = path.join(root, 'bounded-a')
    const second = path.join(root, 'bounded-b')
    await writeManifest(root, 'bounded-a', { serve: 'node -e "setInterval(() => {}, 1000)"' })
    await writeManifest(root, 'bounded-b', { serve: 'node -e "setInterval(() => {}, 1000)"' })

    const run = bounded.start(request(first, 'serve'))
    assert.throws(() => bounded.start(request(second, 'serve')), SpawnFailure)
    bounded.dispose()
    assert.equal(bounded.get(run.id), undefined)
  })

  test('close removes a finished run from the table', async () => {
    const dir = path.join(root, 'closes')
    await writeManifest(root, 'closes', { ping: 'node -e "console.log(\'pong\')"' })
    const run = manager.start(request(dir, 'ping'))
    await waitFor(() => {
      const current = manager.get(run.id)
      return current !== undefined && current.status !== 'running' ? current : undefined
    })

    assert.equal(manager.close(run.id), true)
    assert.equal(manager.get(run.id), undefined)
    assert.equal(manager.close(run.id), false)
  })

  test('keeps the output tail of a failing script', async () => {
    const dir = path.join(root, 'fails')
    await writeManifest(root, 'fails', {
      boom: 'node -e "console.error(\'first\'); console.error(\'second\'); process.exit(3)"',
    })

    const run = manager.start(request(dir, 'boom'))
    const finished = await waitFor(() => {
      const current = manager.get(run.id)
      return current !== undefined && current.status !== 'running' ? current : undefined
    })
    assert.equal(finished.status, 'failed')
    assert.equal(finished.exitCode, 3)
    const log = manager.log(run.id)
    assert.ok(log !== undefined)
    assert.equal(finished.outputLines, log.total)
    assert.ok(log.total >= log.lines.length)
    assert.deepEqual(log.lines.slice(-2).map(line => line.text), ['first', 'second'])
    assert.deepEqual(log.lines.slice(-2).map(line => line.stream), ['stderr', 'stderr'])
    assert.equal(log.truncated, false)
    assert.equal(log.command, 'npm run boom')
  })

  test('closeAll stops every executing run and keeps a failure readable', async () => {
    const failing = path.join(root, 'keep-failure')
    await writeManifest(root, 'keep-failure', { boom: 'node -e "process.exit(1)"' })
    const failure = manager.start(request(failing, 'boom'))
    await waitFor(() => {
      const current = manager.get(failure.id)
      return current !== undefined && current.status !== 'running' ? current : undefined
    })

    const serving = path.join(root, 'close-all')
    await writeManifest(root, 'close-all', {
      serveA: 'node -e "setInterval(() => {}, 1000)"',
      serveB: 'node -e "setInterval(() => {}, 1000)"',
    })
    const first = manager.start(request(serving, 'serveA'))
    const second = manager.start(request(serving, 'serveB'))

    assert.equal(manager.closeAll(), 2)
    assert.equal(manager.activeCount, 0)
    assert.equal(manager.get(first.id), undefined)
    assert.equal(manager.get(second.id), undefined)
    // The failure is the record of what went wrong; closing the card keeps it.
    assert.ok(manager.get(failure.id) !== undefined)
    assert.ok(manager.log(failure.id) !== undefined)
  })

  test('keeps stdout and stderr halves apart', async () => {
    const dir = path.join(root, 'interleaved')
    await writeManifest(root, 'interleaved', {
      split: 'node -e "process.stdout.write(\'PARTIAL-OUT\'); setTimeout(() => console.error(\'ERR-LINE\'), 120)"',
    })

    const run = manager.start(request(dir, 'split'))
    await waitFor(() => {
      const current = manager.get(run.id)
      return current !== undefined && current.status !== 'running' ? current : undefined
    })

    const log = manager.log(run.id)
    assert.ok(log !== undefined)
    const texts = log.lines.map(line => line.text)
    // A shared partial buffer would splice these into "PARTIAL-OUTERR-LINE".
    assert.ok(!texts.includes('PARTIAL-OUTERR-LINE'), `spliced line in ${JSON.stringify(texts)}`)
    assert.ok(texts.includes('ERR-LINE'))
  })

  test('closeAll escalates to SIGKILL when the child ignores SIGTERM', async () => {
    const dir = path.join(root, 'stubborn')
    await writeManifest(root, 'stubborn', {
      stuck: 'node -e "process.on(\'SIGTERM\', () => {}); setInterval(() => {}, 1000)"',
    })

    const kills: number[] = []
    const originalKill = process.kill
    // The escalation is what a forgotten run would otherwise lose.
    process.kill = ((pid: number, signal?: NodeJS.Signals | number) => {
      if (signal === 'SIGKILL') kills.push(pid)
      return originalKill.call(process, pid, signal as NodeJS.Signals)
    }) as typeof process.kill
    try {
      const run = manager.start(request(dir, 'stuck'))
      assert.equal(manager.closeAll(), 1)
      assert.equal(manager.get(run.id), undefined)
      await waitFor(() => (kills.length > 0 ? true : undefined), 8000)
    } finally {
      process.kill = originalKill
    }
  })

  test('keeps failures when the count bound evicts finished runs', async () => {
    const bounded = new RunManager(testConfig({ maxRetainedRuns: 2 }))
    try {
      const failDir = path.join(root, 'evict-fail')
      await writeManifest(root, 'evict-fail', { boom: 'node -e "process.exit(4)"' })
      const failed = bounded.start(request(failDir, 'boom'))
      await waitFor(() => {
        const current = bounded.get(failed.id)
        return current !== undefined && current.status !== 'running' ? current : undefined
      })

      // Two quick successes are enough to exceed the bound of two.
      for (const name of ['evict-a', 'evict-b']) {
        await writeManifest(root, name, { ping: 'node -e "console.log(1)"' })
        const run = bounded.start(request(path.join(root, name), 'ping'))
        await waitFor(() => {
          const current = bounded.get(run.id)
          return current !== undefined && current.status !== 'running' ? current : undefined
        })
      }
      await new Promise<void>(resolve => { setTimeout(resolve, 80) })

      // The failure is what someone comes back to read, so it is evicted last.
      assert.ok(bounded.get(failed.id) !== undefined, 'the failure survived the count bound')
      assert.ok(bounded.log(failed.id) !== undefined)
    } finally {
      bounded.dispose()
    }
  })

  test('keeps a failure longer than a success', async () => {
    const brief = new RunManager(testConfig({ retainFinishedSeconds: 0, retainFailedSeconds: 60 }))
    try {
      const okDir = path.join(root, 'retain-ok')
      const failDir = path.join(root, 'retain-fail')
      await writeManifest(root, 'retain-ok', { ping: 'node -e "console.log(\'pong\')"' })
      await writeManifest(root, 'retain-fail', { boom: 'node -e "process.exit(2)"' })

      const ok = brief.start(request(okDir, 'ping'))
      // A zero-lifetime success can be pruned before a poll ever sees it end.
      await waitFor(() => brief.get(ok.id) === undefined ? true : undefined)
      const failed = brief.start(request(failDir, 'boom'))
      await waitFor(() => {
        const current = brief.get(failed.id)
        return current !== undefined && current.status !== 'running' ? current : undefined
      })

      assert.equal(brief.get(ok.id), undefined)
      assert.ok(brief.get(failed.id) !== undefined)
    } finally {
      brief.dispose()
    }
  })
})
describe('RunManager unload', { skip: !hasNpm }, () => {
  let root = ''

  before(async () => {
    root = await tempDirectory()
  })

  after(async () => {
    await removeDirectory(root)
  })

  test('unload terminates first and only kills after the grace period', async () => {
    const manager = new RunManager(testConfig())
    const calls: string[] = []
    const originalKill = process.kill
    // The children are detached, so the group signal is the only way to reach
    // them; capturing both kinds is what proves the order.
    process.kill = ((pid: number, signal?: NodeJS.Signals | number) => {
      calls.push(String(signal))
      return originalKill.call(process, pid, signal as NodeJS.Signals)
    }) as typeof process.kill
    try {
      await writeManifest(root, 'unload-order', {
        stuck: 'node -e "process.on(\'SIGTERM\', () => {}); setInterval(() => {}, 1000)"',
      })
      manager.start(request(path.join(root, 'unload-order'), 'stuck'))
      await new Promise<void>(resolve => { setTimeout(resolve, 300) })
      await manager.dispose()
    } finally {
      process.kill = originalKill
    }
    const term = calls.indexOf('SIGTERM')
    const kill = calls.indexOf('SIGKILL')
    assert.notEqual(term, -1, 'the group was terminated first')
    assert.ok(kill > term, `SIGKILL must follow SIGTERM, got ${calls.join(',')}`)
  })

  test('unload kills a detached descendant recorded while the run lived', async () => {
    const dir = path.join(root, 'unload-detached')
    await writeManifest(root, 'unload-detached', { spawn: 'node root.js' })
    await writeFileAt(root, 'unload-detached/worker.js',
      'process.on(\'SIGTERM\', () => {}); setInterval(() => {}, 1000);\n')
    await writeFileAt(root, 'unload-detached/root.js', [
      "const { spawn } = require('node:child_process')",
      "const { writeFileSync } = require('node:fs')",
      "const { join } = require('node:path')",
      "const child = spawn(process.execPath, [join(__dirname, 'worker.js')], { detached: true, stdio: 'ignore' })",
      "writeFileSync(join(__dirname, 'worker.pid'), String(child.pid))",
      "process.on('SIGTERM', () => {})",
      'setInterval(() => {}, 1000)',
      '',
    ].join('\n'))
    const manager = new RunManager(testConfig(), undefined, {
      ledger: { write: async () => {} },
      probe: systemProcProbe(),
    })
    const pidFile = path.join(dir, 'worker.pid')
    manager.start(request(dir, 'spawn'))
    const workerPid = await waitFor(() => {
      try {
        const pid = Number(readFileSync(pidFile, 'utf8'))
        return Number.isSafeInteger(pid) && pid > 1 ? pid : undefined
      } catch {
        return undefined
      }
    }, 8000)
    // One ledger snapshot (3 s) must see the detached worker before unload.
    await new Promise<void>(resolve => { setTimeout(resolve, 3400) })
    await manager.dispose()
    await waitFor(() => {
      try {
        process.kill(workerPid, 0)
        return undefined
      } catch {
        return true
      }
    }, 3000)
  })

  test('unload stops accepting new runs', async () => {
    const manager = new RunManager(testConfig())
    await manager.dispose()
    assert.throws(() => manager.start(request(path.join(root, 'unload-order'), 'stuck')), SpawnFailure)
  })
})
