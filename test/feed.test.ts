/**
 * The read-only `runScripts` service other client plugins subscribe to.
 *
 * Two rules matter to a notification consumer and neither is visible in a
 * screenshot: a hidden page must keep polling while a feed consumer exists,
 * and a click must be able to open the exact run's log (or learn that the run
 * is gone so the caller can fall back).
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { RunSummary } from '../src/protocol.ts'
import { store } from '../src/client/store.ts'

/** One run in the shape the Host returns. */
function run(id: string, status: RunSummary['status']): RunSummary {
  return {
    id,
    repoName: 'alpha',
    repoRelPath: 'alpha',
    packageRelPath: '',
    packageName: 'alpha',
    script: id,
    command: `npm run ${id}`,
    status,
    exitCode: status === 'running' ? null : 0,
    previewUrl: null,
    lastLine: null,
    outputLines: 0,
    startedAt: 1,
    endedAt: status === 'running' ? null : 2,
  }
}

/** Answer one JSON envelope. */
function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('run notification feed', () => {
  test('a feed subscriber keeps polling while hidden, and revealRun opens a live run', async () => {
    const originalFetch = globalThis.fetch
    const originalDocument = (globalThis as { document?: Document }).document
    const calls: string[] = []
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return reply({
        ok: true,
        value: {
          workspaces: [],
          runs: [run('run-live', 'running')],
          version: '0.0.0',
          shortcuts: { panel: 'a', workspace: 'b', repo: 'c', search: 'd' },
        },
      })
    }) as typeof fetch
    // Node has no page; emulate the minimized/occluded window a notification
    // consumer must still observe.
    ;(globalThis as { document?: Document }).document = { visibilityState: 'hidden' } as Document

    let seen: readonly RunSummary[] = []
    const off = store.subscribeFeed(() => { seen = store.getFeedSnapshot().runs })
    try {
      const deadline = Date.now() + 1_000
      while (calls.length === 0 && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 10))
      }
      assert.ok(calls.length > 0, 'a hidden page still polls when a feed consumer is attached')
      assert.deepEqual(seen.map(item => item.id), ['run-live'])

      assert.equal(store.revealRun('run-live'), true)
      assert.equal(store.getSnapshot().logOpen, 'run-live')
      assert.equal(store.revealRun('run-gone'), false)
    } finally {
      off()
      globalThis.fetch = originalFetch
      if (originalDocument === undefined) delete (globalThis as { document?: Document }).document
      else (globalThis as { document?: Document }).document = originalDocument
    }
  })
})
