/** The Host route surface: validation, scanning, launching, stopping, closing. */
import assert from 'node:assert/strict'
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import type { RunLog, RunSummary, ScanResult } from '../src/protocol.ts'
import { registerRoutes, type ConnectionFetchLike } from '../src/routes.ts'
import { resolveBinary, RunManager } from '../src/runs.ts'
import { markGit, removeDirectory, tempDirectory, testConfig, waitFor, writeManifest } from './helpers.ts'

/** One captured route. */
interface CapturedRoute {
  readonly path: string
  readonly methods: readonly string[]
  readonly fetch: (request: Request) => Promise<Response>
}

/** Collect the routes a plugin registers. */
function captureFetch(): { fetch: ConnectionFetchLike; routes: Map<string, CapturedRoute> } {
  const routes = new Map<string, CapturedRoute>()
  return {
    routes,
    fetch: {
      register(route) {
        routes.set(route.path, route)
        return () => {}
      },
    },
  }
}

/** Call one captured route with an optional JSON body. */
async function call(
  routes: Map<string, CapturedRoute>,
  suffix: string,
  body?: unknown,
  method: 'GET' | 'POST' = 'POST',
): Promise<{ status: number; body: unknown }> {
  const route = [...routes.values()].find(candidate => candidate.path.endsWith(suffix))
  assert.ok(route, `route ${suffix} is registered`)
  const request = new Request(`http://127.0.0.1/api${suffix}`, method === 'GET'
    ? { method }
    : {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
  const response = await route.fetch(request)
  return { status: response.status, body: await response.json() }
}

/** Poll one async probe until it answers, or fail at the deadline. */
async function waitForAsync<T>(probe: () => Promise<T | undefined>, timeoutMs = 15000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await probe()
    if (value !== undefined) return value
    if (Date.now() > deadline) throw new Error('waitForAsync: deadline exceeded')
    await new Promise<void>(resolve => { setTimeout(resolve, 50) })
  }
}

const hasNpm = resolveBinary('npm', process.env.PATH) !== null

describe('registerRoutes', { skip: !hasNpm }, () => {
  let root = ''
  let outside = ''
  let routes: Map<string, CapturedRoute>
  let runs: RunManager

  before(async () => {
    root = await realpath(await tempDirectory())
    outside = await realpath(await tempDirectory())
    await markGit(root, 'alpha')
    await writeManifest(root, 'alpha', {
      ping: 'node -e "console.log(\'pong\')"',
      serve: 'node -e "console.log(\'http://localhost:4999\'); setInterval(() => {}, 1000)"',
    })
    await writeManifest(root, 'alpha/apps/web', { dev: 'node -e "console.log(\'dev\')"' })
    await markGit(root, 'beta')
    await writeManifest(root, 'beta', { build: 'node -e "console.log(\'built\')"' })
    await markGit(outside, 'elsewhere')
    await writeManifest(outside, 'elsewhere', { ping: 'node -e "console.log(\'pong\')"' })

    const captured = captureFetch()
    routes = captured.routes
    runs = new RunManager(testConfig())
    registerRoutes({
      config: testConfig(),
      runs,
      workspaces: () => [
        { id: 'w1', title: 'Workspace', path: root },
        { id: 'w2', title: 'Other', path: outside },
      ],
      fetch: captured.fetch,
    })
  })

  after(async () => {
    runs.dispose()
    await removeDirectory(root)
    await removeDirectory(outside)
  })

  test('registers every route under one prefix', () => {
    const paths = [...routes.keys()].sort()
    assert.equal(paths.length, 12)
    for (const route of paths) assert.match(route, /^\/api\/plugins\/dsh-run-scripts\//u)
  })

  test('answers state with workspaces and runs', async () => {
    const { status, body } = await call(routes, '/state', undefined, 'GET')
    assert.equal(status, 200)
    const envelope = body as { ok: true; value: { workspaces: { path: string }[]; runs: RunSummary[]; version: string } }
    assert.equal(envelope.ok, true)
    assert.deepEqual(envelope.value.workspaces.map(workspace => workspace.path).sort(), [root, outside].sort())
    assert.equal(typeof envelope.value.version, 'string')
    assert.ok(envelope.value.version.length > 0)
    assert.deepEqual(envelope.value.runs, [])
  })

  test('scans a registered workspace and groups the monorepo', async () => {
    const { status, body } = await call(routes, '/scan', { root, force: true })
    assert.equal(status, 200)
    const envelope = body as { ok: true; value: ScanResult }
    assert.deepEqual(envelope.value.repos.map(repo => repo.name), ['alpha', 'beta'])
    const alpha = envelope.value.repos[0]
    assert.deepEqual(alpha?.packages.map(pkg => pkg.relPath), ['', 'apps/web'])
  })

  test('reuses the scan cache unless forced', async () => {
    await call(routes, '/scan', { root, force: true })
    const cached = await call(routes, '/scan', { root })
    const forced = await call(routes, '/scan', { root, force: true })
    const cachedAt = (cached.body as { value: ScanResult }).value.scannedAt
    const forcedAt = (forced.body as { value: ScanResult }).value.scannedAt
    assert.equal(typeof cachedAt, 'number')
    assert.ok(forcedAt >= cachedAt)
  })

  test('refuses a root that is not a registered workspace', async () => {
    const stranger = path.join(root, 'alpha')
    const { status, body } = await call(routes, '/scan', { root: stranger })
    assert.equal(status, 403)
    assert.equal((body as { error: { code: string } }).error.code, 'workspace-not-allowed')
  })

  test('rejects a body that is not JSON', async () => {
    const route = [...routes.values()].find(candidate => candidate.path.endsWith('/scan'))
    assert.ok(route)
    const response = await route.fetch(new Request('http://127.0.0.1/api/scan', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'nope',
    }))
    assert.equal(response.status, 400)
    const body = await response.json() as { error: { code: string } }
    assert.equal(body.error.code, 'bad-request')
  })

  test('refuses a package directory outside the workspace', async () => {
    const { status, body } = await call(routes, '/runs/start', {
      root,
      packageDir: path.join(outside, 'elsewhere'),
      script: 'ping',
    })
    assert.equal(status, 403)
    assert.equal((body as { error: { code: string } }).error.code, 'invalid-package-dir')
  })

  test('refuses an unknown script', async () => {
    const { status, body } = await call(routes, '/runs/start', {
      root,
      packageDir: path.join(root, 'alpha'),
      script: 'does-not-exist',
    })
    assert.equal(status, 404)
    assert.equal((body as { error: { code: string } }).error.code, 'script-not-found')
  })

  test('starts, observes, stops, and closes one run', async () => {
    const started = await call(routes, '/runs/start', {
      root,
      packageDir: path.join(root, 'alpha'),
      script: 'serve',
    })
    assert.equal(started.status, 200)
    const run = (started.body as { value: RunSummary }).value
    assert.equal(run.status, 'running')
    assert.equal(run.repoName, 'alpha')
    assert.equal(run.command, 'npm run serve')

    const previewed = await waitFor(() => {
      const current = runs.get(run.id)
      return current !== undefined && current.previewUrl !== null ? current : undefined
    })
    assert.equal(previewed.previewUrl, 'http://localhost:4999')

    const stopped = await call(routes, '/runs/stop', { id: run.id })
    assert.equal(stopped.status, 200)

    await waitFor(() => {
      const current = runs.get(run.id)
      return current !== undefined && current.status !== 'running' ? current : undefined
    })

    const closed = await call(routes, '/runs/close', { id: run.id })
    assert.equal(closed.status, 200)
    assert.equal(runs.get(run.id), undefined)
  })

  test('answers run-not-found for an unknown id', async () => {
    const { status, body } = await call(routes, '/runs/stop', { id: 'run-missing' })
    assert.equal(status, 404)
    assert.equal((body as { error: { code: string } }).error.code, 'run-not-found')
  })

  test('serves the output tail of one run', async () => {
    const started = await call(routes, '/runs/start', {
      root,
      packageDir: path.join(root, 'alpha'),
      script: 'ping',
    })
    const run = (started.body as { value: RunSummary }).value

    const tail = await waitForAsync(async () => {
      const { body } = await call(routes, '/runs/log', { id: run.id })
      const value = (body as { ok: true; value: RunLog }).value
      return value.lines.length > 0 ? value : undefined
    })
    assert.ok(tail.lines.some(line => line.text.includes('pong')))
    assert.equal(tail.command, 'npm run ping')
    assert.equal(tail.truncated, false)

    await call(routes, '/runs/close', { id: run.id })
  })

  test('refuses a log request without an id, and for an unknown run', async () => {
    const missing = await call(routes, '/runs/log', {})
    assert.equal(missing.status, 400)
    assert.equal((missing.body as { error: { code: string } }).error.code, 'bad-request')

    const stranger = await call(routes, '/runs/log', { id: 'run-missing' })
    assert.equal(stranger.status, 404)
    assert.equal((stranger.body as { error: { code: string } }).error.code, 'run-not-found')
  })

  test('close-all stops every executing run', async () => {
    const started = await call(routes, '/runs/start', {
      root,
      packageDir: path.join(root, 'alpha'),
      script: 'serve',
    })
    const run = (started.body as { value: RunSummary }).value
    assert.equal(run.status, 'running')

    const closed = await call(routes, '/runs/close-all', {})
    assert.equal(closed.status, 200)
    assert.equal((closed.body as { value: { stopped: number } }).value.stopped, 1)
    assert.equal(runs.get(run.id), undefined)

    const idle = await call(routes, '/runs/close-all', {})
    assert.equal((idle.body as { value: { stopped: number } }).value.stopped, 0)
  })

  test('refuses a close-all without a JSON body', async () => {
    const route = [...routes.values()].find(candidate => candidate.path.endsWith('/runs/close-all'))
    assert.ok(route)
    // The body is not read, but requiring it is what makes a cross-site caller
    // preflight: this is the widest write the plugin exposes.
    const response = await route.fetch(new Request('http://127.0.0.1/api/runs/close-all', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'stop',
    }))
    assert.equal(response.status, 400)
    const body = await response.json() as { error: { code: string } }
    assert.equal(body.error.code, 'bad-request')
  })
})
describe('configuration routes', { skip: !hasNpm }, () => {
  let root = ''
  let routes: Map<string, CapturedRoute>
  let runs: RunManager
  let saved: Record<string, unknown> | null

  before(async () => {
    root = await realpath(await tempDirectory())
    await markGit(root, 'alpha')
    await writeManifest(root, 'alpha', { ping: 'node -e "console.log(\'pong\')"' })
    const captured = captureFetch()
    routes = captured.routes
    runs = new RunManager(testConfig())
    saved = null
    registerRoutes({
      config: testConfig({ scanDepth: 3, packageManager: 'pnpm' }),
      runs,
      workspaces: () => [{ id: 'w1', title: 'Workspace', path: root }],
      fetch: captured.fetch,
      saveConfig: async (patch) => { saved = { ...patch } },
    })
  })

  after(async () => {
    runs.dispose()
    await removeDirectory(root)
  })

  test('reports the live values and that they are writable', async () => {
    const { status, body } = await call(routes, '/config', undefined, 'GET')
    assert.equal(status, 200)
    const envelope = body as { ok: true; value: { values: Record<string, unknown>; editable: boolean } }
    assert.equal(envelope.value.editable, true)
    assert.equal(envelope.value.values.scanDepth, 3)
    assert.equal(envelope.value.values.packageManager, 'pnpm')
    assert.equal(envelope.value.values.maxConcurrentRuns, 4)
  })

  test('writes only the submitted fields', async () => {
    const { status } = await call(routes, '/config/save', { scanDepth: 5, maxRepos: 120 })
    assert.equal(status, 200)
    assert.deepEqual(saved, { scanDepth: 5, maxRepos: 120 })
  })

  test('refuses an unknown key instead of writing it', async () => {
    saved = null
    const { status, body } = await call(routes, '/config/save', { mystery: 1 })
    assert.equal(status, 400)
    assert.equal((body as { error: { code: string } }).error.code, 'bad-request')
    assert.equal(saved, null)
  })

  test('refuses an out-of-range value', async () => {
    saved = null
    const { status, body } = await call(routes, '/config/save', { scanDepth: 99 })
    assert.equal(status, 400)
    assert.match((body as { error: { message: string } }).error.message, /between/u)
    assert.equal(saved, null)
  })

  test('refuses an empty change', async () => {
    const { status } = await call(routes, '/config/save', {})
    assert.equal(status, 400)
  })
})

describe('state shortcuts', { skip: !hasNpm }, () => {
  let root = ''
  let routes: Map<string, CapturedRoute>
  let runs: RunManager

  before(async () => {
    root = await realpath(await tempDirectory())
    await markGit(root, 'alpha')
    await writeManifest(root, 'alpha', { ping: 'node -e "console.log(\'pong\')"' })
    const captured = captureFetch()
    routes = captured.routes
    runs = new RunManager(testConfig())
    registerRoutes({
      config: testConfig({
        shortcutPanel: 'primary+shift+KeyR',
        shortcutWorkspace: 'primary+shift+KeyW',
        shortcutRepo: 'primary+shift+KeyK',
        shortcutSearch: 'primary+shift+KeyF',
      }),
      runs,
      workspaces: () => [{ id: 'w1', title: 'Workspace', path: root }],
      fetch: captured.fetch,
    })
  })

  after(async () => {
    runs.dispose()
    await removeDirectory(root)
  })

  test('reports the configured chords so the client can register them', async () => {
    const { status, body } = await call(routes, '/state', undefined, 'GET')
    assert.equal(status, 200)
    const envelope = body as {
      ok: true
      value: { shortcuts: Record<string, string> }
    }
    assert.deepEqual(envelope.value.shortcuts, {
      panel: 'primary+shift+KeyR',
      workspace: 'primary+shift+KeyW',
      repo: 'primary+shift+KeyK',
      search: 'primary+shift+KeyF',
    })
  })
})

describe('leftover-process routes', () => {
  let root = ''
  let routes: Map<string, CapturedRoute>
  let runs: RunManager
  let reaped: readonly string[] | null

  before(async () => {
    root = await realpath(await tempDirectory())
    const captured = captureFetch()
    routes = captured.routes
    runs = new RunManager(testConfig())
    reaped = null
    registerRoutes({
      config: testConfig(),
      runs,
      workspaces: () => [{ id: 'w1', title: 'Workspace', path: root }],
      fetch: captured.fetch,
      orphans: {
        async list() {
          return { orphans: [], advisories: [] }
        },
        async reap(ids) {
          reaped = ids
          return ids.map(id => ({ id, ok: true as const, signalled: [901], killed: [] }))
        },
        async dismiss(id) {
          return id === 'run-a'
        },
      },
    })
  })

  after(async () => {
    await runs.dispose()
    await removeDirectory(root)
  })

  test('answers an empty sweep', async () => {
    const { status, body } = await call(routes, '/orphans', undefined, 'GET')
    assert.equal(status, 200)
    const envelope = body as { ok: true; value: { orphans: unknown[]; advisories: unknown[] } }
    assert.deepEqual(envelope.value, { orphans: [], advisories: [] })
  })

  test('reaps only the ids it was given', async () => {
    const { status, body } = await call(routes, '/orphans/reap', { ids: ['run-a'] })
    assert.equal(status, 200)
    assert.deepEqual(reaped, ['run-a'])
    const envelope = body as { ok: true; value: { outcomes: { id: string; signalled: number[] }[] } }
    assert.deepEqual(envelope.value.outcomes[0]?.signalled, [901])
  })

  test('refuses a reap body that names no run', async () => {
    const { status } = await call(routes, '/orphans/reap', { ids: [] })
    assert.equal(status, 400)
  })

  test('refuses pids in place of run ids', async () => {
    const { status } = await call(routes, '/orphans/reap', { ids: [901] })
    assert.equal(status, 400)
  })

  test('dismisses a known record and refuses an unknown one', async () => {
    assert.equal((await call(routes, '/orphans/dismiss', { id: 'run-a' })).status, 200)
    assert.equal((await call(routes, '/orphans/dismiss', { id: 'run-z' })).status, 404)
  })
})

describe('leftover routes without a sweep', () => {
  test('answers 501 instead of pretending the list is empty', async () => {
    const captured = captureFetch()
    const runs = new RunManager(testConfig())
    try {
      registerRoutes({
        config: testConfig(),
        runs,
        workspaces: () => [],
        fetch: captured.fetch,
      })
      const { status } = await call(captured.routes, '/orphans', undefined, 'GET')
      assert.equal(status, 501)
    } finally {
      await runs.dispose()
    }
  })
})
