/**
 * One browser-side store shared by the panel and the floating card.
 *
 * The Store is a plain observable: components read it with
 * `useSyncExternalStore`, and every mutation replaces the snapshot object so a
 * render can compare by identity. The Host remains the source of truth for the
 * run table; this store only mirrors it and translates user intent into route
 * calls.
 */
import type { RunStatus, RunSummary, ScanResult, ShortcutConfig, WorkspaceOption } from '../protocol.ts'
import { ApiError, closeRun, fetchScan, fetchState, startRun, stopRun } from './api.ts'
import { cardMinimized, pushRecentRun, setCardMinimized, setLastWorkspace } from './prefs.ts'

/** One transient, translatable message. */
export type Notice =
  | { readonly kind: 'started'; readonly script: string; readonly at: number }
  | { readonly kind: 'alreadyRunning'; readonly script: string; readonly at: number }
  | { readonly kind: 'stopped'; readonly script: string; readonly at: number }
  | {
    readonly kind: 'finished'
    readonly script: string
    readonly status: RunStatus
    readonly exitCode: number | null
    readonly lastLine: string | null
    readonly at: number
  }
  | { readonly kind: 'error'; readonly code: string; readonly message: string; readonly at: number }

/** The most recent failed run, kept until the user dismisses it. */
export interface FailureRecord {
  readonly repoName: string
  readonly packageRelPath: string
  readonly script: string
  readonly exitCode: number | null
  readonly lastLine: string | null
  readonly at: number
}

/** Screen rect of the header-corner anchor the run card follows. */
export interface CardAnchor {
  readonly top: number
  readonly bottom: number
  readonly right: number
}

/** Immutable snapshot the UI renders. */
export interface StoreState {
  /** True once the first `/state` answer arrived. */
  readonly ready: boolean
  readonly workspaces: readonly WorkspaceOption[]
  readonly version: string
  readonly runs: readonly RunSummary[]
  /** Chords the Host configuration asks for; the client re-registers on change. */
  readonly shortcuts: ShortcutConfig | null
  /** Workspace currently scanned, as an absolute path. */
  readonly root: string | null
  readonly scan: ScanResult | null
  readonly scanning: boolean
  /** Error code of the last failed scan. */
  readonly scanError: string | null
  /** Error code of a failed initial `/state` call. */
  readonly bootError: string | null
  /** Bumped when the recent-command list changed, so the panel re-reads it. */
  readonly recentRevision: number
  readonly notice: Notice | null
  /** Last failed run, shown until dismissed so its reason is not lost. */
  readonly lastFailure: FailureRecord | null
  /** Whether the modal the shortcut opens is on screen. */
  readonly dialogOpen: boolean
  /** Bumped when a shortcut asks the panel to take focus. */
  readonly focusRequest: number
  /** Which control the focus request targets. */
  readonly focusTarget: 'list' | 'workspace' | 'repo' | 'search'
  /** Bumped every time the focus request must be re-applied. */
  /** Where the conversation header's corner sits, when a Session is open. */
  readonly anchor: CardAnchor | null
  /** Why the global shortcut could not be registered, when it could not. */
  readonly shortcutError: string | null
  readonly minimized: boolean
}

/** How long a restart waits for the previous process group to exit. */
const RESTART_GRACE_MS = 400

/** Poll interval while something runs. */
const ACTIVE_POLL_MS = 1000
/** Poll interval while nothing runs. */
const IDLE_POLL_MS = 6000

/** Compare two run tables for the transition edges this store reports. */
function terminalTransitions(previous: readonly RunSummary[], next: readonly RunSummary[]): RunSummary[] {
  const before = new Map(previous.map(run => [run.id, run.status]))
  const changed: RunSummary[] = []
  for (const run of next) {
    if (run.status === 'running') continue
    if (before.get(run.id) === run.status) continue
    changed.push(run)
  }
  return changed
}

/** Observable store instance. */
export class RunScriptsStore {
  private state: StoreState = {
    ready: false,
    workspaces: [],
    version: '',
    runs: [],
    shortcuts: null,
    root: null,
    scan: null,
    scanning: false,
    scanError: null,
    bootError: null,
    recentRevision: 0,
    notice: null,
    lastFailure: null,
    dialogOpen: false,
    focusRequest: 0,
    focusTarget: 'list',
    anchor: null,
    shortcutError: null,
    minimized: cardMinimized(),
  }

  private readonly listeners = new Set<() => void>()
  private readonly starting = new Set<string>()
  /** Absolute launch target of each run started in this page, for restarts. */
  private readonly launches = new Map<string, { root: string; packageDir: string }>()
  /** False until the first run table arrived; that answer is a baseline, not a change. */
  private hydrated = false
  private attached = 0
  private bootstrapped = false
  private pollTimer: ReturnType<typeof setTimeout> | null = null

  /** Current immutable snapshot. */
  readonly getSnapshot = (): StoreState => this.state

  /** Subscribe to snapshot changes. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Replace part of the snapshot and notify. */
  private patch(next: Partial<StoreState>): void {
    this.state = { ...this.state, ...next }
    for (const listener of [...this.listeners]) listener()
  }

  /** Mount one consumer: the first mount bootstraps and starts polling. */
  attach(): void {
    this.attached += 1
    if (this.attached === 1) this.schedulePoll(0)
    if (!this.bootstrapped) void this.bootstrap()
  }

  /** Unmount one consumer: the last unmount stops polling. */
  detach(): void {
    this.attached -= 1
    if (this.attached > 0) return
    this.attached = 0
    if (this.pollTimer !== null) clearTimeout(this.pollTimer)
    this.pollTimer = null
  }

  /** Read workspaces and the run table once. */
  async bootstrap(): Promise<void> {
    if (this.bootstrapped) return
    this.bootstrapped = true
    try {
      const snapshot = await fetchState()
      this.patch({
        ready: true,
        bootError: null,
        workspaces: snapshot.workspaces,
        runs: snapshot.runs,
        version: snapshot.version,
        shortcuts: snapshot.shortcuts,
      })
    } catch (error) {
      this.patch({ bootError: error instanceof ApiError ? error.code : 'network' })
      this.fail(error)
    }
  }

  /** Retry a failed initial `/state` call. */
  async retryBootstrap(): Promise<void> {
    if (this.state.ready) return
    this.bootstrapped = false
    this.patch({ bootError: null })
    await this.bootstrap()
  }

  /** Re-read the run table; also reports fresh terminal transitions. */
  private async refresh(): Promise<void> {
    try {
      const snapshot = await fetchState()
      const baseline = !this.hydrated
      this.hydrated = true
      const changed = baseline ? [] : terminalTransitions(this.state.runs, snapshot.runs)
      const newest = changed.sort((left, right) => (right.endedAt ?? 0) - (left.endedAt ?? 0))[0]
      // Drop launch targets for runs the Host has already forgotten.
      const live = new Set(snapshot.runs.map(run => run.id))
      for (const id of [...this.launches.keys()]) if (!live.has(id)) this.launches.delete(id)
      const failure = newest?.status === 'failed'
        ? {
          repoName: newest.repoName,
          packageRelPath: newest.packageRelPath,
          script: newest.script,
          exitCode: newest.exitCode,
          lastLine: newest.lastLine,
          at: Date.now(),
        }
        : this.state.lastFailure
      this.patch({
        ready: true,
        workspaces: snapshot.workspaces,
        runs: snapshot.runs,
        version: snapshot.version,
        shortcuts: snapshot.shortcuts,
        lastFailure: failure,
        notice: newest === undefined
          ? this.state.notice
          : {
            kind: 'finished',
            script: newest.script,
            status: newest.status,
            exitCode: newest.exitCode,
            lastLine: newest.lastLine,
            at: Date.now(),
          },
      })
    } catch (error) {
      this.fail(error)
    }
  }

  /** Keep one poll loop alive for as long as any consumer is mounted. */
  private schedulePoll(delay: number): void {
    if (this.pollTimer !== null) clearTimeout(this.pollTimer)
    const tick = async (): Promise<void> => {
      if (this.attached === 0) return
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') await this.refresh()
      const running = this.state.runs.some(run => run.status === 'running')
      this.schedulePoll(running ? ACTIVE_POLL_MS : IDLE_POLL_MS)
    }
    this.pollTimer = setTimeout(() => { void tick() }, delay)
  }

  /** Record a failed route call as a translatable notice. */
  private fail(error: unknown): void {
    if (error instanceof ApiError) {
      this.patch({ notice: { kind: 'error', code: error.code, message: error.message, at: Date.now() } })
      return
    }
    this.patch({
      notice: {
        kind: 'error',
        code: 'network',
        message: error instanceof Error ? error.message : String(error),
        at: Date.now(),
      },
    })
  }

  /**
   * Choose the workspace to scan and load its repositories.
   * @param root - absolute workspace path.
   * @param force - bypass the Host scan cache.
   */
  async selectRoot(root: string, force = false): Promise<void> {
    const sameRoot = this.state.root === root
    this.patch({ root, scanning: true, scanError: null, ...sameRoot ? {} : { scan: null } })
    try {
      const scan = await fetchScan(root, force)
      // A slower earlier request must not overwrite a newer workspace.
      if (this.state.root !== root) return
      // Only a successful scan counts as "the workspace the user works in".
      setLastWorkspace(root)
      this.patch({ scan, scanning: false, root: scan.root })
    } catch (error) {
      if (this.state.root !== root) return
      if (error instanceof ApiError) {
        this.patch({ scanning: false, scanError: error.code })
      } else {
        this.patch({ scanning: false, scanError: 'network' })
        this.fail(error)
      }
    }
  }

  /** Rescan the current workspace, ignoring the Host cache. */
  async rescan(): Promise<void> {
    const root = this.state.root
    if (root === null) return
    await this.selectRoot(root, true)
  }

  /**
   * Start one script and mirror the resulting run.
   * @param input - workspace root, package directory, script name.
   * @param labels - repository and package identity for the recent list.
   */
  async run(
    input: { root: string; packageDir: string; script: string },
    labels: { repoRelPath: string; packageRelPath: string },
  ): Promise<void> {
    const duplicate = this.state.runs.find(run => run.status === 'running'
      && run.script === input.script
      && run.repoRelPath === labels.repoRelPath
      && run.packageRelPath === labels.packageRelPath)
    if (duplicate !== undefined) {
      this.patch({ notice: { kind: 'alreadyRunning', script: input.script, at: Date.now() } })
      return
    }
    try {
      const run = await startRun(input)
      this.launches.set(run.id, { root: input.root, packageDir: input.packageDir })
      const others = this.state.runs.filter(item => item.id !== run.id)
      pushRecentRun(input.root, {
        repoRelPath: labels.repoRelPath,
        packageRelPath: labels.packageRelPath,
        script: input.script,
      })
      this.patch({
        runs: [run, ...others],
        notice: { kind: 'started', script: run.script, at: Date.now() },
        recentRevision: this.state.recentRevision + 1,
      })
    } catch (error) {
      this.fail(error)
    }
  }

  /** Ask one run to stop; the row disappears once the Host reports it terminal. */
  async stop(id: string): Promise<void> {
    const target = this.state.runs.find(run => run.id === id)
    try {
      const updated = await stopRun(id)
      this.patch({
        runs: this.state.runs.map(run => (run.id === updated.id ? updated : run)),
        notice: target === undefined
          ? this.state.notice
          : { kind: 'stopped', script: target.script, at: Date.now() },
      })
    } catch (error) {
      this.fail(error)
    }
  }

  /** Stop (when needed) and forget one run immediately. */
  async close(id: string): Promise<void> {
    try {
      await closeRun(id)
      this.launches.delete(id)
      this.patch({ runs: this.state.runs.filter(run => run.id !== id) })
    } catch (error) {
      this.fail(error)
    }
  }

  /**
   * Stop one run and launch the same script again.
   * @param run - the running script shown in the card.
   */
  async restart(run: RunSummary): Promise<void> {
    const target = this.launchTargetOf(run)
    if (target === null) {
      this.fail(new ApiError('bad-request', 'no workspace to relaunch that script in'))
      return
    }
    const key = `restart\u0000${run.id}`
    if (!this.beginStart(key)) return
    try {
      await closeRun(run.id)
      this.launches.delete(run.id)
      this.patch({ runs: this.state.runs.filter(item => item.id !== run.id) })
      // Give the old process group a moment to release its port before the
      // replacement asks for the same one.
      await new Promise<void>(resolve => { setTimeout(resolve, RESTART_GRACE_MS) })
      const fresh = await startRun({
        root: target.root,
        packageDir: target.packageDir,
        script: run.script,
      })
      this.launches.set(fresh.id, target)
      pushRecentRun(target.root, {
        repoRelPath: fresh.repoRelPath,
        packageRelPath: fresh.packageRelPath,
        script: fresh.script,
      })
      this.patch({
        runs: [fresh, ...this.state.runs],
        notice: { kind: 'started', script: fresh.script, at: Date.now() },
        recentRevision: this.state.recentRevision + 1,
      })
    } catch (error) {
      this.fail(error)
    } finally {
      this.endStart(key)
    }
  }

  /** The absolute launch target of one run, remembered or derived from the active workspace. */
  private launchTargetOf(run: RunSummary): { root: string; packageDir: string } | null {
    const remembered = this.launches.get(run.id)
    if (remembered !== undefined) return remembered
    const root = this.state.root
    if (root === null) return null
    const parts = [root.replace(/[\\/]+$/u, ''), run.repoRelPath, run.packageRelPath]
      .filter(part => part !== '')
    return { root, packageDir: parts.join('/') }
  }

  /** Flip the card's minimised flag and remember it. */
  toggleMinimized(): void {
    const minimized = !this.state.minimized
    this.patch({ minimized })
    setCardMinimized(minimized)
  }

  /** Expand the card. */
  restoreCard(): void {
    if (!this.state.minimized) return
    this.patch({ minimized: false })
    setCardMinimized(false)
  }

  /** Announce that the recent-command list changed. */
  bumpRecent(): void {
    this.patch({ recentRevision: this.state.recentRevision + 1 })
  }

  /** Publish the header-corner rect the card aligns to. */
  setAnchor(anchor: CardAnchor | null): void {
    const current = this.state.anchor
    if (current === anchor) return
    if (current !== null && anchor !== null
      && current.top === anchor.top && current.bottom === anchor.bottom && current.right === anchor.right) return
    this.patch({ anchor })
  }

  /** Record a failed shortcut registration so the panel can show it. */
  setShortcutError(message: string | null): void {
    if (this.state.shortcutError === message) return
    this.patch({ shortcutError: message })
  }

  /**
   * Ask the panel to focus one control.
   * @param target - the list row, or one of the three toolbar controls.
   */
  requestFocus(target: 'list' | 'workspace' | 'repo' | 'search' = 'list'): void {
    this.patch({ focusRequest: this.state.focusRequest + 1, focusTarget: target })
  }

  /** Answer whether one script target has a start request in flight. */
  isStarting(key: string): boolean {
    return this.starting.has(key)
  }

  /** Mark one script target as starting; the caller must settle it. */
  beginStart(key: string): boolean {
    if (this.starting.has(key)) return false
    this.starting.add(key)
    this.patch({})
    return true
  }

  /** Clear one in-flight start marker. */
  endStart(key: string): void {
    if (!this.starting.delete(key)) return
    this.patch({})
  }

  /** Drop the retained failure note. */
  dismissFailure(): void {
    if (this.state.lastFailure === null) return
    this.patch({ lastFailure: null })
  }

  /**
   * Ask for the modal to be shown.
   *
   * Focus is requested in the same patch so the surface opens with the list
   * ready for the arrows instead of the user pressing a second key.
   */
  openDialog(): void {
    this.patch({ dialogOpen: true, focusRequest: this.state.focusRequest + 1, focusTarget: 'list' })
  }

  /** Hide the modal. */
  closeDialog(): void {
    if (!this.state.dialogOpen) return
    this.patch({ dialogOpen: false })
  }

  /** Show the modal when hidden, hide it when shown. */
  toggleDialog(): void {
    if (this.state.dialogOpen) this.closeDialog()
    else this.openDialog()
  }

  /** Drop a stale notice once its toast window passed. */
  clearNotice(at: number): void {
    if (this.state.notice?.at !== at) return
    this.patch({ notice: null })
  }
}

/** One store for the whole page: panel and card must observe the same runs. */
export const store = new RunScriptsStore()