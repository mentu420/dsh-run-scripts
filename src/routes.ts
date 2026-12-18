/**
 * Host fetch routes for the browser half.
 *
 * Every route answers one JSON envelope. The Host owns every decision: a scan
 * root must be a registered workspace, a launch directory must live inside that
 * workspace and declare the requested script, and only
 * `<package manager> run <script>` is ever executed — the browser never sends a
 * command string.
 */
import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { validateConfigPatch, type RunScriptsConfig } from './config.ts'
import type { OrphanServiceLike } from './orphans.ts'
import type {
  ConfigSnapshot, JsonConfigValue, OrphanList, ReapOutcome, RouteErr, RouteErrorCode, RouteResult,
  RunSummary, ScanResult, StateSnapshot, WorkspaceOption,
} from './protocol.ts'
import { PKG_VERSION, ROUTE_PREFIX } from './route.ts'
import { RunManager, SpawnFailure } from './runs.ts'
import { inspectPackage, scanWorkspace } from './scan.ts'

/** Largest request body accepted, in bytes. */
const MAX_BODY_BYTES = 64 * 1024

/** Most leftover runs one reap request may name. */
const MAX_REAP_IDS = 32

/** One registered workspace, as the Host registry reports it. */
export interface WorkspaceInfo {
  readonly id: string
  readonly title: string
  readonly path: string
}

/** The slice of the Host connection fetch service this plugin registers on. */
export interface ConnectionFetchLike {
  register(route: {
    readonly path: string
    readonly methods: readonly string[]
    readonly requestBody?: 'buffered'
    readonly fetch: (request: Request) => Promise<Response>
  }): () => Promise<void> | void
}

/** Everything the routes need from the plugin context. */
export interface RouteDeps {
  readonly config: RunScriptsConfig
  readonly runs: RunManager
  readonly workspaces: () => readonly WorkspaceInfo[]
  readonly fetch: ConnectionFetchLike
  /**
   * Persist a validated configuration change. Absent when the profile cannot
   * write configuration (no config editor, or no owning Loader row), which the
   * browser half renders as a read-only form.
   */
  readonly saveConfig?: (patch: Partial<RunScriptsConfig>) => Promise<void>
  /**
   * Leftover-process sweep. Absent when the Host could not build one, which the
   * panel renders as "not tracked" instead of an empty list.
   */
  readonly orphans?: OrphanServiceLike
}

/** Answer JSON with one envelope. */
function send(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** Successful envelope. */
function ok<T>(value: T): Response {
  const body: RouteResult<T> = { ok: true, value }
  return send(200, body)
}

/** Failed envelope. */
function fail(status: number, code: RouteErrorCode, message: string): Response {
  const body: RouteErr = { ok: false, error: { code, message } }
  return send(status, body)
}

/** Read a JSON object body, or `undefined` when it is not acceptable. */
async function readJsonBody(request: Request): Promise<Record<string, unknown> | undefined> {
  const type = request.headers.get('content-type') ?? ''
  if (!type.toLowerCase().includes('application/json')) return undefined
  let text: string
  try {
    text = await request.text()
  } catch {
    return undefined
  }
  if (text.length > MAX_BODY_BYTES) return undefined
  if (text.trim() === '') return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
  return parsed as Record<string, unknown>
}

/** Canonicalise one path, reporting the original when it no longer exists. */
async function canonical(target: string): Promise<string> {
  try {
    return await realpath(target)
  } catch {
    return path.resolve(target)
  }
}

/** Answer whether one path equals or sits below another. */
function within(parent: string, child: string): boolean {
  if (child === parent) return true
  const prefix = parent.endsWith(path.sep) ? parent : `${parent}${path.sep}`
  return child.startsWith(prefix)
}

/** Per-root scan cache with a time bound. */
class ScanCache {
  private readonly entries = new Map<string, { result: ScanResult; at: number }>()

  constructor(private readonly ttlMs: number) {}

  get(root: string): ScanResult | undefined {
    const entry = this.entries.get(root)
    if (entry === undefined) return undefined
    if (Date.now() - entry.at > this.ttlMs) {
      this.entries.delete(root)
      return undefined
    }
    return entry.result
  }

  set(root: string, result: ScanResult): void {
    this.entries.set(root, { result, at: Date.now() })
  }

  clear(): void {
    this.entries.clear()
  }
}

/** Register every route and return one disposer. */
export function registerRoutes(deps: RouteDeps): () => Promise<void> {
  const cache = new ScanCache(Math.max(0, deps.config.scanCacheSeconds) * 1000)

  /** Resolve a workspace root, canonicalised, or answer why it is refused. */
  const resolveRoot = async (raw: unknown): Promise<{ root: string } | { error: Response }> => {
    if (typeof raw !== 'string' || raw.trim() === '') {
      return { error: fail(400, 'bad-request', 'body.root must be a workspace path') }
    }
    const requested = await canonical(raw)
    for (const entry of deps.workspaces()) {
      const known = await canonical(entry.path)
      if (known === requested) return { root: known }
    }
    return { error: fail(403, 'workspace-not-allowed', 'that directory is not a registered workspace') }
  }

  const state = async (): Promise<Response> => {
    const workspaces: WorkspaceOption[] = []
    for (const entry of deps.workspaces()) {
      workspaces.push({ id: entry.id, title: entry.title, path: await canonical(entry.path) })
    }
    const snapshot: StateSnapshot = {
      workspaces,
      runs: deps.runs.list(),
      version: PKG_VERSION,
      shortcuts: {
        panel: deps.config.shortcutPanel,
        workspace: deps.config.shortcutWorkspace,
        repo: deps.config.shortcutRepo,
        search: deps.config.shortcutSearch,
      },
    }
    return ok(snapshot)
  }

  const scan = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    const resolved = await resolveRoot(body.root)
    if ('error' in resolved) return resolved.error
    const force = body.force === true
    if (!force) {
      const cached = cache.get(resolved.root)
      if (cached !== undefined) return ok(cached)
    }
    try {
      const result = await scanWorkspace(resolved.root, deps.config)
      cache.set(resolved.root, result)
      return ok(result)
    } catch (error) {
      return fail(500, 'scan-failed', error instanceof Error ? error.message : String(error))
    }
  }

  const start = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    const resolved = await resolveRoot(body.root)
    if ('error' in resolved) return resolved.error
    const { root } = resolved
    if (typeof body.packageDir !== 'string' || body.packageDir === '') {
      return fail(400, 'bad-request', 'body.packageDir is required')
    }
    if (typeof body.script !== 'string' || body.script === '') {
      return fail(400, 'bad-request', 'body.script is required')
    }
    const dir = await canonical(body.packageDir)
    if (!within(root, dir)) {
      return fail(403, 'invalid-package-dir', 'the package directory is outside the workspace')
    }
    const pkg = await inspectPackage(dir, root, deps.config)
    if (pkg === null) {
      return fail(404, 'invalid-package-dir', 'no package.json with scripts in that directory')
    }
    const script = pkg.scripts.find(entry => entry.name === body.script)
    if (script === undefined) {
      return fail(404, 'script-not-found', `that package has no "${String(body.script)}" script`)
    }
    const repo = await repoOf(root, dir)
    try {
      const run = deps.runs.start({
        root,
        repoName: repo.name,
        repoRelPath: repo.relPath,
        packageRelPath: pkg.relPath,
        packageName: pkg.packageName,
        dir,
        packageManager: pkg.packageManager,
        script: script.name,
      })
      return ok(run)
    } catch (error) {
      if (error instanceof SpawnFailure) {
        return error.code === 'busy'
          ? fail(429, 'too-many-runs', error.message)
          : fail(500, 'spawn-failed', error.message)
      }
      return fail(500, 'spawn-failed', error instanceof Error ? error.message : String(error))
    }
  }

  const stop = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    if (typeof body.id !== 'string' || body.id === '') return fail(400, 'bad-request', 'body.id is required')
    const run: RunSummary | undefined = deps.runs.stop(body.id)
    if (run === undefined) return fail(404, 'run-not-found', 'that run is no longer tracked')
    return ok(run)
  }

  const close = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    if (typeof body.id !== 'string' || body.id === '') return fail(400, 'bad-request', 'body.id is required')
    const closed = deps.runs.close(body.id)
    if (!closed) return fail(404, 'run-not-found', 'that run is no longer tracked')
    return ok({ closed: true as const })
  }

  /** Answer the retained output tail of one run. */
  const readLog = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    if (typeof body.id !== 'string' || body.id === '') return fail(400, 'bad-request', 'body.id is required')
    const log = deps.runs.log(body.id)
    if (log === undefined) return fail(404, 'run-not-found', 'that run is no longer tracked')
    return ok(log)
  }

  /**
   * Stop every executing run; terminal runs keep their output.
   *
   * The body is required even though nothing in it is read: a JSON content type
   * is what makes a cross-site request preflight, and this route is the widest
   * write this plugin exposes.
   */
  const closeAll = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    const stopped = deps.runs.closeAll()
    return ok({ stopped })
  }

  /** List what a previous Host left running, plus any listener on the ports it announced. */
  const listOrphans = async (): Promise<Response> => {
    if (deps.orphans === undefined) {
      return fail(501, 'orphans-unavailable', 'this Host does not track leftover processes')
    }
    let list: OrphanList
    try {
      list = await deps.orphans.list()
    } catch (error) {
      return fail(500, 'orphans-unavailable', error instanceof Error ? error.message : String(error))
    }
    return ok(list)
  }

  /**
   * Reap leftover runs by ledger identity.
   *
   * Only ids are accepted: a pid from the browser would be a pid this Host never
   * verified, which is the one thing this route must never act on.
   */
  const reapOrphans = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    const raw = body.ids
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_REAP_IDS) {
      return fail(400, 'bad-request', `body.ids must list 1 to ${String(MAX_REAP_IDS)} leftover runs`)
    }
    if (raw.some(id => typeof id !== 'string' || id === '')) {
      return fail(400, 'bad-request', 'every id in body.ids must be a run id')
    }
    if (deps.orphans === undefined) {
      return fail(501, 'orphans-unavailable', 'this Host does not track leftover processes')
    }
    try {
      const outcomes: ReapOutcome[] = await deps.orphans.reap(raw as string[])
      return ok({ outcomes })
    } catch (error) {
      return fail(500, 'orphans-unavailable', error instanceof Error ? error.message : String(error))
    }
  }

  /** Hide one leftover run from later sweeps. */
  const dismissOrphan = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    if (typeof body.id !== 'string' || body.id === '') return fail(400, 'bad-request', 'body.id is required')
    if (deps.orphans === undefined) {
      return fail(501, 'orphans-unavailable', 'this Host does not track leftover processes')
    }
    let dismissed: boolean
    try {
      dismissed = await deps.orphans.dismiss(body.id)
    } catch (error) {
      return fail(500, 'orphans-unavailable', error instanceof Error ? error.message : String(error))
    }
    if (!dismissed) return fail(404, 'orphan-not-found', 'no record of that run remains')
    return ok({ dismissed: true as const })
  }

  /** Report the live configuration and whether it can be written. */
  const readConfig = async (): Promise<Response> => {
    const values: Record<string, JsonConfigValue> = {}
    for (const [key, value] of Object.entries(deps.config)) {
      if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') values[key] = value
    }
    const snapshot: ConfigSnapshot = { values, editable: deps.saveConfig !== undefined }
    return ok(snapshot)
  }

  /** Write the changed fields through the Loader, which restarts the row. */
  const writeConfig = async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request)
    if (body === undefined) return fail(400, 'bad-request', 'expected a JSON body')
    const checked = validateConfigPatch(body)
    if (!checked.ok) return fail(400, 'bad-request', checked.message)
    if (Object.keys(checked.value).length === 0) return fail(400, 'bad-request', 'no configuration fields to save')
    if (deps.saveConfig === undefined) {
      return fail(400, 'config-failed', 'this profile cannot write plugin configuration')
    }
    try {
      await deps.saveConfig(checked.value)
      return ok({ saved: true as const })
    } catch (error) {
      return fail(500, 'config-failed', error instanceof Error ? error.message : String(error))
    }
  }

  const options = { requestBody: 'buffered' as const }
  const disposers = [
    deps.fetch.register({ path: `${ROUTE_PREFIX}/state`, methods: ['GET'], ...options, fetch: state }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/scan`, methods: ['POST'], ...options, fetch: scan }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/runs/start`, methods: ['POST'], ...options, fetch: start }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/runs/stop`, methods: ['POST'], ...options, fetch: stop }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/runs/close`, methods: ['POST'], ...options, fetch: close }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/runs/close-all`, methods: ['POST'], ...options, fetch: closeAll }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/runs/log`, methods: ['POST'], ...options, fetch: readLog }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/orphans`, methods: ['GET'], ...options, fetch: listOrphans }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/orphans/reap`, methods: ['POST'], ...options, fetch: reapOrphans }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/orphans/dismiss`, methods: ['POST'], ...options, fetch: dismissOrphan }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/config`, methods: ['GET'], ...options, fetch: readConfig }),
    deps.fetch.register({ path: `${ROUTE_PREFIX}/config/save`, methods: ['POST'], ...options, fetch: writeConfig }),
  ]
  return async () => {
    cache.clear()
    for (const dispose of disposers) await dispose()
  }
}

/** Answer whether one path exists. */
async function exists(target: string): Promise<boolean> {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

/**
 * Identify the repository that owns one package directory.
 * @param root - canonical workspace root.
 * @param dir - canonical package directory inside it.
 * @returns the repository's workspace-relative path and display name.
 */
async function repoOf(root: string, dir: string): Promise<{ relPath: string; name: string }> {
  if (await exists(path.join(root, '.git'))) return { relPath: '', name: path.basename(root) }
  const relative = path.relative(root, dir).split(path.sep).join('/')
  const first = relative.split('/')[0] ?? ''
  if (first === '') return { relPath: '', name: path.basename(root) }
  return { relPath: first, name: first }
}
