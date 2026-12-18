/**
 * One browser-side store shared by the panel and the floating card.
 *
 * The Store is a plain observable: components read it with
 * `useSyncExternalStore`, and every mutation replaces the snapshot object so a
 * render can compare by identity. The Host remains the source of truth for the
 * run table; this store only mirrors it and translates user intent into route
 * calls.
 */
import type {
  OrphanSummary, PortAdvisory, RunStatus, RunSummary, ScanResult, ShortcutConfig, WorkspaceOption,
} from '../protocol.ts'
import {
  ApiError, closeAllRuns, closeRun, dismissOrphan as dismissOrphanCall, fetchOrphans, fetchScan,
  fetchState, reapOrphans as reapOrphansCall, startRun, stopRun,
} from './api.ts'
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
  | { readonly kind: 'orphansReaped'; readonly count: number; readonly at: number }
  | { readonly kind: 'error'; readonly code: string; readonly message: string; readonly at: number }

/** The most recent failed run, kept until the user dismisses it. */
export interface FailureRecord {
  /** Identity of the failed run, so its output can be read after the fact. */
  readonly runId: string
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
  /**
   * When the user last dismissed the failure banner.
   *
   * A watermark rather than a single id: dismissing the newer of two failures
   * must not resurrect the older one, and an id-only record does exactly that.
   */
  readonly hiddenFailureAt: number
  /** Run whose output the log view is showing. */
  readonly logOpen: string | null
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
  /** Processes a previous Host left running, and the listeners on their ports. */
  readonly orphans: readonly OrphanSummary[]
  readonly orphanAdvisories: readonly PortAdvisory[]
  /** True once the Host answered, so an empty list is not shown as "loading". */
  readonly orphansLoaded: boolean
  /** Set when this profile cannot report leftovers at all. */
  readonly orphansUnavailable: boolean
  /** Ids with a reap request in flight. */
  readonly orphansBusy: readonly string[]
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

/**
 * The newest failed run in one table, unless the user already dismissed it.
 *
 * Deriving this from the table instead of from an observed transition means a
 * page that opens *after* a script failed still shows why it failed. A dismissal
 * covers every failure that had already ended at that moment, so dismissing the
 * second of two failures cannot resurrect the first.
 * @param runs - the current run table.
 * @param hiddenAt - end time of the last dismissal, or `0`.
 */
export function failureOf(runs: readonly RunSummary[], hiddenAt: number): FailureRecord | null {
  let newest: RunSummary | null = null
  for (const run of runs) {
    if (run.status !== 'failed') continue
    if ((run.endedAt ?? 0) <= hiddenAt) continue
    if (newest === null || (run.endedAt ?? 0) > (newest.endedAt ?? 0)) newest = run
  }
  if (newest === null) return null
  return {
    runId: newest.id,
    repoName: newest.repoName,
    packageRelPath: newest.packageRelPath,
    script: newest.script,
    exitCode: newest.exitCode,
    lastLine: newest.lastLine,
    at: newest.endedAt ?? Date.now(),
  }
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
    hiddenFailureAt: 0,
    logOpen: null,
    dialogOpen: false,
    focusRequest: 0,
    focusTarget: 'list',
    anchor: null,
    shortcutError: null,
    minimized: cardMinimized(),
    orphans: [],
    orphanAdvisories: [],
    orphansLoaded: false,
    orphansUnavailable: false,
    orphansBusy: [],
  }

  private readonly listeners = new Set<() => void>()
  private readonly starting = new Set<string>()
  /** Absolute launch target of each run started in this page, for restarts. */
  private readonly launches = new Map<string, { root: string; packageDir: string }>()
  /** False until the first run table arrived; that answer is a baseline, not a change. */
  private hydrated = false
  private attached = 0
  /** Outside consumers (another client plugin) that need the table while hidden. */
  private feedWatchers = 0
  private bootstrapped = false
  private pollTimer: ReturnType<typeof setTimeout> | null = null

  /** Current immutable snapshot. */
  readonly getSnapshot = (): StoreState => this.state

  /** The run table as an outside consumer reads it (the `runScripts` service). */
  readonly getFeedSnapshot = (): { ready: boolean; runs: readonly RunSummary[] } => ({
    ready: this.state.ready,
    runs: this.state.runs,
  })

  /** Subscribe to snapshot changes. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Subscribe an outside consumer (another client plugin) to the run table.
   *
   * Unlike `subscribe`, this keeps the poll loop alive while the page is
   * hidden: a notification consumer needs terminal transitions even when the
   * window is minimized or behind another app, which is exactly when the UI's
   * visible-only refresh would skip them.
   * @param listener - called after each snapshot change.
   * @returns unsubscribe.
   */
  readonly subscribeFeed = (listener: () => void): (() => void) => {
    this.feedWatchers += 1
    const off = this.subscribe(listener)
    if (this.feedWatchers === 1) this.schedulePoll(0)
    let done = false
    return () => {
      if (done) return
      done = true
      this.feedWatchers = Math.max(0, this.feedWatchers - 1)
      off()
      // Stop the loop when neither the UI nor a feed consumer is left.
      if (this.feedWatchers === 0 && this.attached === 0 && this.pollTimer !== null) {
        clearTimeout(this.pollTimer)
        this.pollTimer = null
      }
    }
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
    // A feed consumer keeps the loop running; its own unsubscribe stops it.
    if (this.feedWatchers > 0) return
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
        lastFailure: failureOf(snapshot.runs, this.state.hiddenFailureAt),
      })
      void this.refreshOrphans()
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
      const failure = failureOf(snapshot.runs, this.state.hiddenFailureAt)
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
      if (this.attached === 0 && this.feedWatchers === 0) return
      // The UI alone keeps the cheaper visible-only refresh; an outside feed
      // consumer needs the table while hidden as well, or a run that ends in
      // the background would never reach it.
      const visible = typeof document === 'undefined' || document.visibilityState === 'visible'
      if (visible || this.feedWatchers > 0) await this.refresh()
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
   * @param run - the script shown in the card or the log view.
   * @returns the replacement run's id, or `null` when it could not start.
   */
  async restart(run: RunSummary): Promise<string | null> {
    const target = this.launchTargetOf(run)
    if (target === null) {
      this.fail(new ApiError('bad-request', 'no workspace to relaunch that script in'))
      return null
    }
    const key = `restart\u0000${run.id}`
    if (!this.beginStart(key)) return null
    try {
      const executing = run.status === 'running'
      if (executing) {
        await closeRun(run.id)
        this.launches.delete(run.id)
        this.patch({ runs: this.state.runs.filter(item => item.id !== run.id) })
        // Give the old process group a moment to release its port before the
        // replacement asks for the same one.
        await new Promise<void>(resolve => { setTimeout(resolve, RESTART_GRACE_MS) })
      }
      const fresh = await startRun({
        root: target.root,
        packageDir: target.packageDir,
        script: run.script,
      })
      // Only a started replacement makes the old row expendable: when the start
      // fails, the failure — and the output it points at — must stay readable.
      if (!executing) {
        this.launches.delete(run.id)
        try {
          await closeRun(run.id)
        } catch {
          /* the stale row is cosmetic; the fresh run already exists */
        }
        this.patch({ runs: this.state.runs.filter(item => item.id !== run.id) })
      }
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
      return fresh.id
    } catch (error) {
      this.fail(error)
      return null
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

  /**
   * Show one run's output.
   * @param runId - the run whose log was asked for.
   */
  openLog(runId: string): void {
    if (this.state.logOpen === runId) return
    this.patch({ logOpen: runId })
  }

  /**
   * Open one run's output log for an outside consumer.
   * @param runId - identity from the feed snapshot.
   * @returns true when the run is still in the table, so the log has something
   *   to read; false when it was already recycled.
   */
  readonly revealRun = (runId: string): boolean => {
    if (!this.state.runs.some(run => run.id === runId)) return false
    this.openLog(runId)
    return true
  }

  /** Hide the log view. */
  closeLog(): void {
    if (this.state.logOpen === null) return
    this.patch({ logOpen: null })
  }

  /**
   * Stop every executing run and take the card away.
   *
   * Terminal runs stay in the table: a failure's output is what the panel's
   * failure banner points at, and closing the card must not lose it.
   */
  async closeAll(): Promise<void> {
    if (this.state.runs.some(run => run.status === 'running')) {
      try {
        await closeAllRuns()
      } catch (error) {
        this.fail(error)
        return
      }
    }
    const remaining = this.state.runs.filter(run => run.status !== 'running')
    const live = new Set(remaining.map(run => run.id))
    for (const id of [...this.launches.keys()]) if (!live.has(id)) this.launches.delete(id)
    const open = this.state.logOpen
    this.patch({
      runs: remaining,
      notice: null,
      logOpen: open !== null && live.has(open) ? open : null,
      lastFailure: failureOf(remaining, this.state.hiddenFailureAt),
    })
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

  /** Drop the retained failure note, and keep it from coming back on the next poll. */
  dismissFailure(): void {
    const failure = this.state.lastFailure
    if (failure === null) return
    this.patch({ lastFailure: null, hiddenFailureAt: failure.at })
  }

  /**
   * Read the Host's leftover-process sweep.
   *
   * A profile that cannot report leftovers answers 501. That is a capability
   * fact rather than a failure, so it is recorded as unavailable instead of
   * raising a notice the user cannot act on.
   */
  async refreshOrphans(): Promise<void> {
    if (this.state.orphansUnavailable) return
    try {
      const list = await fetchOrphans()
      this.patch({ orphans: list.orphans, orphanAdvisories: list.advisories, orphansLoaded: true })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'orphans-unavailable') {
        this.patch({ orphans: [], orphanAdvisories: [], orphansLoaded: true, orphansUnavailable: true })
        return
      }
      this.fail(error)
    }
  }

  /**
   * Reap the named leftovers, then re-read the sweep.
   * @param ids - ledger identities shown by the panel.
   */
  async reapOrphans(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return
    this.patch({ orphansBusy: [...new Set([...this.state.orphansBusy, ...ids])] })
    try {
      const { outcomes } = await reapOrphansCall(ids)
      let signalled = 0
      let refusal: { readonly code: string; readonly message: string } | null = null
      for (const outcome of outcomes) {
        if (outcome.ok) {
          signalled += outcome.signalled.length
          continue
        }
        refusal ??= { code: outcome.code, message: outcome.message }
      }
      this.patch({
        notice: refusal === null
          ? { kind: 'orphansReaped', count: signalled, at: Date.now() }
          : { kind: 'error', code: refusal.code, message: refusal.message, at: Date.now() },
      })
    } catch (error) {
      this.fail(error)
    } finally {
      this.patch({ orphansBusy: this.state.orphansBusy.filter(id => !ids.includes(id)) })
      await this.refreshOrphans()
    }
  }

  /**
   * Hide one leftover entry; the record stays on disk, marked dismissed.
   * @param id - ledger identity.
   */
  async dismissOrphan(id: string): Promise<void> {
    this.patch({ orphans: this.state.orphans.filter(entry => entry.id !== id) })
    try {
      await dismissOrphanCall(id)
    } catch (error) {
      this.fail(error)
      await this.refreshOrphans()
    }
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
