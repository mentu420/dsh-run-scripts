/**
 * The failure banner and the relaunch that reads it.
 *
 * Both are store-level rules with no visible surface of their own: the banner is
 * derived from the run table on every poll, and a relaunch decides what happens
 * to the row it replaces. They are pinned here because the defects they guard
 * against are invisible in a screenshot.
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { RunSummary } from '../src/protocol.ts'
import { failureOf, store } from '../src/client/store.ts'

/** One finished run, failed, ending at a known instant. */
function failedRun(id: string, endedAt: number): RunSummary {
  return {
    id,
    repoName: 'alpha',
    repoRelPath: 'alpha',
    packageRelPath: '',
    packageName: 'alpha',
    script: id,
    command: `npm run ${id}`,
    status: 'failed',
    exitCode: 1,
    previewUrl: null,
    lastLine: 'boom',
    outputLines: 1,
    startedAt: endedAt - 100,
    endedAt,
  }
}

/** Answer one JSON envelope. */
function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('failure banner', () => {
  test('dismissing the newer failure does not resurrect the older one', () => {
    const older = failedRun('older', 1000)
    const newer = failedRun('newer', 2000)

    assert.equal(failureOf([older, newer], 0)?.runId, 'newer')
    // A dismissal at 2000 covers every failure that had already ended.
    assert.equal(failureOf([older, newer], 2000), null)
    // One that ends afterwards still reaches the banner.
    assert.equal(failureOf([older, newer, failedRun('later', 3000)], 2000)?.runId, 'later')
  })

  test('ignores runs that did not fail', () => {
    const succeeded = { ...failedRun('ok', 5000), status: 'success' as const, exitCode: 0 }
    assert.equal(failureOf([succeeded], 0), null)
  })
})

describe('restart', () => {
  test('keeps the failed run when the replacement cannot start', async () => {
    const failed = failedRun('run-failed', Date.now())
    const original = globalThis.fetch
    const calls: string[] = []
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/state')) {
        return reply({
          ok: true,
          value: {
            workspaces: [{ id: 'w', title: 'W', path: '/w' }],
            runs: [failed],
            version: '0.0.0',
            shortcuts: { panel: 'primary+shift+KeyR', workspace: 'primary+shift+KeyE', repo: 'primary+shift+KeyK', search: 'primary+shift+KeyS' },
          },
        })
      }
      if (url.endsWith('/scan')) {
        return reply({
          ok: true,
          value: { root: '/w', repos: [], stats: { repos: 0, packages: 0, scripts: 0 }, truncated: false, warnings: [], scannedAt: 0 },
        })
      }
      if (url.endsWith('/runs/start')) {
        return reply({ ok: false, error: { code: 'script-not-found', message: 'the script is gone' } }, 404)
      }
      return reply({ ok: false, error: { code: 'bad-request', message: 'unexpected call' } }, 400)
    }) as typeof fetch

    try {
      await store.bootstrap()
      await store.selectRoot('/w')
      const started = await store.restart(failed)

      assert.equal(started, null)
      // The old row must still be there: its output is the only explanation of
      // why the script failed, and a failed relaunch is no reason to lose it.
      assert.ok(
        store.getSnapshot().runs.some(run => run.id === 'run-failed'),
        'the failed run survived a relaunch that could not start',
      )
      // Nothing may forget the row before the replacement exists.
      assert.equal(calls.some(url => url.endsWith('/runs/close')), false)
    } finally {
      globalThis.fetch = original
    }
  })
})
