/** Thin JSON client over this plugin's Host routes. */
import { ROUTE_PREFIX } from '../route.ts'
import type {
  ConfigSnapshot, JsonConfigValue, OrphanList, ReapOutcome, RouteResult, RunLog, RunSummary,
  ScanResult, StateSnapshot,
} from '../protocol.ts'

/** One refused request, carrying the Host's error code. */
export class ApiError extends Error {
  override readonly name = 'ApiError'

  /**
   * @param code - stable route error code, or `network` when the Host did not answer.
   * @param message - the Host's human-readable reason.
   */
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

/** How long one Host request may take before the caller sees a timeout. */
const REQUEST_TIMEOUT_MS = 15000

/** Perform one request and unwrap the Host envelope. */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${ROUTE_PREFIX}${path}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
      ...init,
    })
  } catch (error) {
    if (controller.signal.aborted) throw new ApiError('timeout', 'the Host did not answer in time')
    throw new ApiError('network', error instanceof Error ? error.message : String(error))
  } finally {
    clearTimeout(timer)
  }
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError('network', `unexpected response (${response.status})`)
  }
  const envelope = payload as RouteResult<T>
  if (envelope === null || typeof envelope !== 'object' || !('ok' in envelope)) {
    throw new ApiError('network', 'unexpected response shape')
  }
  if (envelope.ok) return envelope.value
  throw new ApiError(envelope.error.code, envelope.error.message)
}

/** Read workspaces and the current run table. */
export function fetchState(): Promise<StateSnapshot> {
  return call<StateSnapshot>('/state')
}

/**
 * Scan one workspace.
 * @param root - absolute workspace path.
 * @param force - bypass the Host's scan cache.
 */
export function fetchScan(root: string, force: boolean): Promise<ScanResult> {
  return call<ScanResult>('/scan', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ root, force }),
  })
}

/** Start one script. */
export function startRun(input: { root: string; packageDir: string; script: string }): Promise<RunSummary> {
  return call<RunSummary>('/runs/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })
}

/** Ask one run to stop. */
export function stopRun(id: string): Promise<RunSummary> {
  return call<RunSummary>('/runs/stop', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  })
}

/** Stop and forget one run. */
export function closeRun(id: string): Promise<{ closed: true }> {
  return call<{ closed: true }>('/runs/close', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  })
}

/** Read the retained output tail of one run. */
export function fetchLog(id: string): Promise<RunLog> {
  return call<RunLog>('/runs/log', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  })
}

/** Stop every executing run; terminal runs keep their output. */
export function closeAllRuns(): Promise<{ stopped: number }> {
  return call<{ stopped: number }>('/runs/close-all', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  })
}

/** Read what a previous Host left running. */
export function fetchOrphans(): Promise<OrphanList> {
  return call<OrphanList>('/orphans')
}

/**
 * Reap leftover runs.
 * @param ids - ledger identities; the Host never accepts a pid from here.
 */
export function reapOrphans(ids: readonly string[]): Promise<{ outcomes: ReapOutcome[] }> {
  return call<{ outcomes: ReapOutcome[] }>('/orphans/reap', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids }),
  })
}

/** Hide one leftover run from later sweeps. */
export function dismissOrphan(id: string): Promise<{ dismissed: true }> {
  return call<{ dismissed: true }>('/orphans/dismiss', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  })
}

/** Read the live plugin configuration and whether this profile can write it. */
export function fetchConfig(): Promise<ConfigSnapshot> {
  return call<ConfigSnapshot>('/config')
}

/**
 * Persist a configuration change.
 * @param patch - only the fields the user changed.
 */
export function saveConfig(patch: Record<string, JsonConfigValue>): Promise<{ saved: true }> {
  return call<{ saved: true }>('/config/save', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  })
}
