/** Run supervision: real child processes through the local package manager. */
import assert from 'node:assert/strict'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { resolveBinary, RunManager, SpawnFailure } from '../src/runs.ts'
import type { StartRunRequest } from '../src/runs.ts'
import { removeDirectory, tempDirectory, testConfig, waitFor, writeManifest } from './helpers.ts'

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
})