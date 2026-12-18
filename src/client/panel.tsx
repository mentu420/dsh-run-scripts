/**
 * The Run scripts panel: one toolbar row (workspace → repository → search), a
 * Recent group, and the selected target's scripts.
 *
 * Keyboard model: the toolbar controls take focus through their own shortcuts,
 * and the list is one flat row chain with a roving tabindex — the four arrows all
 * walk it, `Enter` runs or collapses the Recent group, `Esc` clears the search.
 * Tab only enters and leaves the list once.
 */
import * as React from 'react'
import type { PackageEntry, RepoEntry, ScanResult, ScriptEntry } from '../protocol.ts'
import {
  buildRowChain, filterRecents, filterScripts, firstRow, formatAgo, hasRow,
  packageOf, resolveRecents, resolveTarget, rowKey, stepRow, targetLabel,
  targetsOf, type Ago, type ControlId, type ResolvedRecent, type Row, type ScriptPair,
  type Target,
} from './rows.ts'
import {
  lastWorkspace, recentCollapsed, recentRuns, removeRecentRun, selectedTarget,
  setRecentCollapsed, setSelectedTarget, type RecentEntry,
} from './prefs.ts'
import { ChevronDown, ChevronRight, ClockGlyph, FolderGlyph, PlayGlyph, TrashGlyph } from './icons.tsx'
import { currentKeycaps, subscribeKeycaps, type CommandKey } from './shortcut.ts'
import {
  panelUi, resetForWorkspace, setCollapsed as setSharedCollapsed, setQuery as setSharedQuery,
  setTarget as setSharedTarget, subscribePanelUi,
} from './ui.ts'
import { store, type Notice, type StoreState } from './store.ts'
import type { PanelProps, Translate } from './types.ts'

/** The three toolbar controls a shortcut can focus. */
type FocusTarget = 'workspace' | 'repo' | 'search'

/**
 * Row keys of the toolbar controls.
 *
 * They are built once because the focus effect compares keys, and the controls
 * sit outside the list container the other rows are looked up in.
 */
const CONTROL_KEYS: Readonly<Record<ControlId, string>> = {
  workspace: rowKey({ kind: 'control', control: 'workspace' }),
  repo: rowKey({ kind: 'control', control: 'repo' }),
  search: rowKey({ kind: 'control', control: 'search' }),
}

/**
 * Keys that only move the roving focus.
 *
 * Auto-repeat is welcome for these, so holding an arrow key walks the list
 * instead of moving one row; `Enter` and `Space` must stay single-shot because
 * they launch a script.
 */
const MOVE_KEYS: ReadonlySet<string> = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End',
])

/** One picker option: a target plus its label and script count. */
interface PickerOption {
  readonly target: Target
  readonly label: string
  readonly scriptCount: number
}

/** Localize one store notice. */
function noticeText(notice: Notice, t: Translate): string {
  switch (notice.kind) {
    case 'error': {
      const key = `error.${notice.code}`
      const translated = t(key)
      return translated === key ? t('error.title') : translated
    }
    case 'started': return t('notice.started', { script: notice.script })
    case 'alreadyRunning': return t('notice.alreadyRunning', { script: notice.script })
    case 'stopped': return t('notice.stopped', { script: notice.script })
    case 'orphansReaped': return t('notice.orphansReaped', { count: notice.count })
    case 'finished':
      return t('status.lastResult', { script: notice.script, status: t(`status.${notice.status}`) })
  }
}

/** Answer whether one script currently executes. */
function isRunning(state: StoreState, ref: { repoRelPath: string; packageRelPath: string; script: string }): boolean {
  return state.runs.some(run => run.status === 'running'
    && run.script === ref.script
    && run.repoRelPath === ref.repoRelPath
    && run.packageRelPath === ref.packageRelPath)
}

/** Every script of one package. */
function scriptsOf(pkg: PackageEntry | null): ScriptPair[] {
  if (pkg === null) return []
  return pkg.scripts.map(script => ({ pkg, script }))
}

/** Render one relative age. */
function agoText(ago: Ago, t: Translate): string {
  if (ago.unit === 'now') return t('time.justNow')
  if (ago.unit === 'minute') return t('time.minutes', { count: ago.value })
  if (ago.unit === 'hour') return t('time.hours', { count: ago.value })
  return t('time.days', { count: ago.value })
}

/** Panel component. */
export function RunScriptsPanel(props: PanelProps): React.ReactElement {
  const t: Translate = props.t ?? ((key: string) => key)
  const dialog = props.surface === 'dialog'
  const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot)
  const caps = React.useSyncExternalStore(subscribeKeycaps, currentKeycaps)
  // Query, target and collapse live in a shared document so the sidebar page and
  // the modal always show the same package and the same search word.
  const ui = React.useSyncExternalStore(subscribePanelUi, panelUi)

  const latestSelector = React.useMemo(() => (snapshot: {
    readonly ids: readonly string[]
    readonly byId: Record<string, { readonly cwd?: string; readonly updatedAt: number }>
  }): string => {
    let current = ''
    let newest = -1
    for (const id of snapshot.ids) {
      const row = snapshot.byId[id]
      if (row === undefined || row.updatedAt <= newest) continue
      newest = row.updatedAt
      current = row.cwd ?? ''
    }
    return current
  }, [])
  const latestCwd = props.useSessions?.(latestSelector) as string | undefined

  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const searchRef = React.useRef<HTMLInputElement | null>(null)
  const workspaceRef = React.useRef<HTMLButtonElement | null>(null)
  const repoRef = React.useRef<HTMLButtonElement | null>(null)

  const { query, target, collapsed } = ui
  const setQuery = setSharedQuery
  const setCollapsed = setSharedCollapsed
  const [focused, setFocused] = React.useState<string | null>(null)
  const [focusTicket, setFocusTicket] = React.useState(0)
  const pendingFocus = React.useRef<string | null>(null)
  const [picker, setPicker] = React.useState<'workspace' | 'repo' | null>(null)
  // The layer is absolutely positioned, so it needs the trigger's own rect.
  const [pickerAnchor, setPickerAnchor] = React.useState<{ left: number; top: number } | null>(null)

  const root = state.root ?? state.workspaces[0]?.path ?? null
  const repos = state.scan?.repos ?? []

  // Pick a workspace once the first `/state` answer arrives.
  React.useEffect(() => {
    if (!state.ready || state.root !== null) return
    const saved = lastWorkspace()
    const remembered = saved === null ? undefined : state.workspaces.find(entry => entry.path === saved)
    if (remembered !== undefined) {
      void store.selectRoot(remembered.path)
      return
    }
    const first = state.workspaces[0]
    if (first === undefined) return
    const matches = (candidate: { path: string }): boolean => latestCwd !== undefined
      && latestCwd !== ''
      && (latestCwd === candidate.path || latestCwd.startsWith(`${candidate.path}/`))
    void store.selectRoot(state.workspaces.find(matches)?.path ?? first.path)
  }, [state.ready, state.root, state.workspaces, latestCwd])

  // Restore the remembered target for this workspace, falling back to the first.
  React.useEffect(() => {
    if (root === null) return
    if (state.scan === null) return
    const stored = selectedTarget(root)
    const resolved = resolveTarget(stored ?? panelUi().target, state.scan.repos)
    resetForWorkspace(resolved, recentCollapsed(root))
  }, [root, state.scan])

  const targetPkg = React.useMemo(() => packageOf(target ?? { repoRelPath: '', packageRelPath: '' }, repos), [target, repos])
  const allScripts = React.useMemo(() => scriptsOf(targetPkg), [targetPkg])
  const recent = React.useMemo(
    () => (root === null ? [] : recentRuns(root)),
    [root, state.recentRevision],
  )
  const resolvedRecents = React.useMemo(() => resolveRecents(recent, repos), [recent, repos])
  const visibleScripts = React.useMemo(() => filterScripts(allScripts, query), [allScripts, query])
  const visibleRecents = React.useMemo(() => filterRecents(resolvedRecents, query), [resolvedRecents, query])
  const searching = query.trim() !== ''

  const chain = React.useMemo(() => buildRowChain({
    scripts: visibleScripts,
    recents: visibleRecents,
    recentsCollapsed: collapsed && !searching,
    target,
  }), [visibleScripts, visibleRecents, collapsed, searching, target])

  const head = firstRow(chain)
  const tabbable = hasRow(chain, focused) ? focused : (head === null ? null : rowKey(head))

  // Move the roving focus and, once the row exists, the DOM focus with it.
  const moveFocus = (key: string | null): void => {
    pendingFocus.current = key
    setFocused(key)
    setFocusTicket(ticket => ticket + 1)
  }

  React.useEffect(() => {
    if (focusTicket === 0) return
    const key = pendingFocus.current
    if (key === null) return
    // The toolbar controls live outside the list container, so they are reached
    // through their own refs; searching `.drs-rows` alone never found them.
    if (key === CONTROL_KEYS.workspace) workspaceRef.current?.focus()
    else if (key === CONTROL_KEYS.repo) repoRef.current?.focus()
    else if (key === CONTROL_KEYS.search) searchRef.current?.focus()
    else {
      const container = containerRef.current
      if (container === null) return
      for (const element of container.querySelectorAll<HTMLElement>('[data-row-key]')) {
        if (element.dataset.rowKey !== key) continue
        element.focus()
        return
      }
    }
  }, [focusTicket])

  // A focus key that no longer exists falls back to the chain's first row.
  React.useEffect(() => {
    if (focused === null || hasRow(chain, focused)) return
    const first = firstRow(chain)
    setFocused(first === null ? null : rowKey(first))
  }, [chain, focused])

  // Honour a focus request from one of the shortcuts.
  //
  // This must run once per request. Depending on `chain` re-ran it on every
  // keystroke (typing changes the filtered rows), and because `focusRequest`
  // keeps its last value the effect then pulled focus back into the list.
  const handledFocusRequest = React.useRef(0)
  React.useEffect(() => {
    if (state.focusRequest === 0 || state.focusRequest === handledFocusRequest.current) return
    handledFocusRequest.current = state.focusRequest
    const target = state.focusTarget
    if (target === 'search') {
      searchRef.current?.focus()
      searchRef.current?.select()
      return
    }
    if (target === 'workspace') {
      workspaceRef.current?.focus()
      openPicker('workspace')
      return
    }
    if (target === 'repo') {
      repoRef.current?.focus()
      openPicker('repo')
      return
    }
    const first = firstRow(chain)
    if (first !== null) moveFocus(rowKey(first))
  }, [state.focusRequest, state.focusTarget, chain])

  const transientNotice = state.notice !== null
    && (state.notice.kind === 'started'
      || state.notice.kind === 'alreadyRunning'
      || state.notice.kind === 'stopped')
  React.useEffect(() => {
    if (!transientNotice || state.notice === null) return
    const at = state.notice.at
    const timer = window.setTimeout(() => { store.clearNotice(at) }, 4000)
    return () => { window.clearTimeout(timer) }
  }, [transientNotice, state.notice])

  /**
   * Move focus to one toolbar control.
   * @param control - which control becomes the tabbable row.
   */
  const focusControl = (control: ControlId): void => {
    moveFocus(rowKey({ kind: 'control', control }))
    if (control === 'search') searchRef.current?.focus()
    else if (control === 'workspace') workspaceRef.current?.focus()
    else repoRef.current?.focus()
  }

  /**
   * Open one picker under its trigger.
   * @param which - the workspace or repository picker.
   */
  const openPicker = (which: 'workspace' | 'repo'): void => {
    if (picker === which) {
      setPicker(null)
      return
    }
    const trigger = which === 'workspace' ? workspaceRef.current : repoRef.current
    if (trigger === null) return
    const rect = trigger.getBoundingClientRect()
    setPickerAnchor({ left: Math.round(rect.left), top: Math.round(rect.bottom + 6) })
    setPicker(which)
  }

  /** Choose one target and remember it. */
  const chooseTarget = (next: Target): void => {
    setSharedTarget(next)
    if (root !== null) setSelectedTarget(root, next)
    setPicker(null)
    // The picker held the focus and is now gone; hand it back to the trigger so
    // the arrows keep working instead of landing on the document.
    focusControl('repo')
  }

  /** Toggle the Recent group and remember the choice. */
  const toggleCollapsed = (next?: boolean): void => {
    const value = next ?? !collapsed
    // `Enter` and the group header both reach this; only a real change may
    // touch storage.
    if (value === collapsed) return
    setSharedCollapsed(value)
    if (root !== null) setRecentCollapsed(root, value)
  }

  /** Launch one script. */
  const launch = (repoRelPath: string, pkg: PackageEntry, script: ScriptEntry): void => {
    if (root === null) return
    const key = rowKey({ kind: 'script', repoRelPath, packageRelPath: pkg.relPath, script: script.name })
    if (!store.beginStart(key)) return
    void store.run(
      { root, packageDir: pkg.dir, script: script.name },
      { repoRelPath, packageRelPath: pkg.relPath },
    ).finally(() => { store.endStart(key) })
  }

  /** Run one recent command. */
  const launchRecent = (entry: ResolvedRecent): void => {
    launch(entry.repoRelPath, entry.pkg, entry.script)
  }

  /** Drop one recent command from the list. */
  const forgetRecent = (entry: ResolvedRecent): void => {
    if (root === null) return
    removeRecentRun(root, {
      repoRelPath: entry.repoRelPath,
      packageRelPath: entry.pkg.relPath,
      script: entry.script.name,
    })
    store.bumpRecent()
  }

  /**
   * Answer whether one row can take the roving focus right now.
   *
   * The repository picker is disabled while a scan runs, and a disabled button
   * silently refuses focus — the arrows must step over it instead of dying.
   * @param row - the row about to receive focus.
   */
  const takesFocus = (row: Row): boolean =>
    !(row.kind === 'control' && row.control === 'repo' && pickerOptions.length === 0)

  /** Handle every arrow/activation key for one row. */
  const onRowKeyDown = (event: React.KeyboardEvent<HTMLElement>, row: Row): void => {
    // A held arrow key repeats the move; a held Enter must not run again.
    if (event.repeat && !MOVE_KEYS.has(event.key)) {
      // Swallow the native activation too: a picker hands focus back to its
      // trigger, and a still-held Enter would otherwise click that button and
      // reopen the dropdown it just closed.
      if (event.key === 'Enter' || event.key === ' ') event.preventDefault()
      return
    }
    const move = (delta: number): void => {
      // A control that cannot take focus right now (the repository picker while a
      // scan is running) is stepped over instead of swallowing the key.
      let cursor = stepRow(chain, rowKey(row), delta)
      while (cursor !== null && !takesFocus(cursor)) {
        cursor = stepRow(chain, rowKey(cursor), delta)
      }
      if (cursor !== null) moveFocus(rowKey(cursor))
    }
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        event.preventDefault()
        move(1)
        return
      case 'ArrowUp':
      case 'ArrowLeft':
        event.preventDefault()
        move(-1)
        return
      case 'Home': {
        event.preventDefault()
        const first = chain.find(takesFocus)
        if (first !== undefined) moveFocus(rowKey(first))
        return
      }
      case 'End': {
        event.preventDefault()
        const last = [...chain].reverse().find(takesFocus)
        if (last !== undefined) moveFocus(rowKey(last))
        return
      }
      case 'Enter':
      case ' ': {
        event.preventDefault()
        if (row.kind === 'control') {
          if (row.control === 'search') {
            searchRef.current?.focus()
            searchRef.current?.select()
            return
          }
          openPicker(row.control)
          return
        }
        if (row.kind === 'recentGroup') {
          toggleCollapsed()
          return
        }
        if (row.kind === 'recent') {
          const entry = visibleRecents.find(candidate => candidate.repoRelPath === row.repoRelPath
            && candidate.pkg.relPath === row.packageRelPath
            && candidate.script.name === row.script)
          if (entry !== undefined) launchRecent(entry)
          return
        }
        const pair = visibleScripts.find(candidate => candidate.script.name === row.script)
        if (pair !== undefined) launch(row.repoRelPath, pair.pkg, pair.script)
        return
      }
      case 'Escape': {
        event.preventDefault()
        if (searching) {
          setQuery('')
          return
        }
        searchRef.current?.focus()
        return
      }
      default:
    }
  }

  const pickerOptions = React.useMemo<PickerOption[]>(() => targetsOf(repos).map((option) => {
    const pkg = packageOf(option, repos)
    return {
      target: option,
      label: targetLabel(option, repos),
      scriptCount: pkg?.scripts.length ?? 0,
    }
  }), [repos])

  const capOf = (key: CommandKey): readonly string[] => caps.get(key) ?? []

  // The modal draws its own title bar, so only the page surface needs one.
  const heading = React.createElement('div', { className: 'drs-heading' },
    dialog ? null : React.createElement('h1', null, t('title')),
    React.createElement('div', { className: 'drs-heading-actions' },
      React.createElement('button', {
        type: 'button',
        className: 'drs-btn',
        disabled: state.scanning || root === null || state.bootError !== null,
        onClick: () => { void store.rescan() },
      }, state.scanning ? t('action.scanning') : t('action.rescan')),
    ),
  )

  const toolbar = React.createElement('div', { className: 'drs-toolbar drs-toolbar-main' },
    React.createElement('button', {
      ref: workspaceRef,
      type: 'button',
      className: 'drs-select-btn',
      'aria-haspopup': 'listbox',
      'aria-expanded': picker === 'workspace',
      title: capHint(t('workspace.label'), capOf('workspace')),
      'data-row-key': rowKey({ kind: 'control', control: 'workspace' }),
      tabIndex: tabbable === rowKey({ kind: 'control', control: 'workspace' }) ? 0 : -1,
      onClick: () => openPicker('workspace'),
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) =>
        onRowKeyDown(event, { kind: 'control', control: 'workspace' }),
    },
    React.createElement(FolderGlyph),
    React.createElement('span', { className: 'drs-select-text' },
      state.workspaces.find(option => option.path === root)?.title ?? t('workspace.label')),
    React.createElement(ChevronDown)),
    React.createElement('button', {
      ref: repoRef,
      type: 'button',
      className: 'drs-select-btn',
      'aria-haspopup': 'listbox',
      'aria-expanded': picker === 'repo',
      disabled: pickerOptions.length === 0,
      title: capHint(t('picker.repo'), capOf('repo')),
      'data-row-key': rowKey({ kind: 'control', control: 'repo' }),
      tabIndex: tabbable === rowKey({ kind: 'control', control: 'repo' }) ? 0 : -1,
      onClick: () => openPicker('repo'),
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) =>
        onRowKeyDown(event, { kind: 'control', control: 'repo' }),
    },
    React.createElement(FolderGlyph),
    React.createElement('span', { className: 'drs-select-text' },
      target === null ? t('picker.repo') : targetLabel(target, repos)),
    React.createElement(ChevronDown)),
    React.createElement('input', {
      ref: searchRef,
      className: 'drs-search',
      type: 'search',
      value: query,
      placeholder: t('search.scripts'),
      'aria-label': t('search.scripts'),
      title: capHint(t('search.scripts'), capOf('search')),
      'data-row-key': rowKey({ kind: 'control', control: 'search' }),
      tabIndex: tabbable === rowKey({ kind: 'control', control: 'search' }) ? 0 : -1,
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => setQuery(event.target.value),
      onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
        // Typing belongs to the input: the vertical arrows and Home/End bubble
        // to the row model so focus can leave for the list, while ←/→ stay with
        // the caret.
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp'
          || event.key === 'Home' || event.key === 'End') {
          onRowKeyDown(event, { kind: 'control', control: 'search' })
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          if (query !== '') setQuery('')
          else searchRef.current?.blur()
        }
      },
    }),
  )

  const pickerLayer = picker === null || pickerAnchor === null
    ? null
    : React.createElement(Picker, {
      t,
      kind: picker,
      anchor: pickerAnchor,
      options: picker === 'workspace'
        ? state.workspaces.map(option => ({
          key: option.path,
          label: option.title,
          detail: option.path,
          selected: option.path === root,
          onPick: () => {
            setPicker(null)
            focusControl('workspace')
            void store.selectRoot(option.path)
          },
        }))
        : pickerOptions.map(option => ({
          key: `${option.target.repoRelPath}\u0000${option.target.packageRelPath}`,
          label: option.label,
          detail: t('picker.scripts', { count: option.scriptCount }),
          selected: target !== null
            && target.repoRelPath === option.target.repoRelPath
            && target.packageRelPath === option.target.packageRelPath,
          onPick: () => chooseTarget(option.target),
        })),
      onClose: () => {
        setPicker(null)
        if (picker === 'workspace') workspaceRef.current?.focus()
        else repoRef.current?.focus()
      },
    })

  const banner = state.notice === null
    ? null
    : React.createElement('p', {
      className: state.notice.kind === 'error' ? 'drs-error' : 'drs-warning',
      role: state.notice.kind === 'error' ? 'alert' : 'status',
    }, noticeText(state.notice, t))

  const shortcutError = state.shortcutError === null
    ? null
    : React.createElement('p', { className: 'drs-error', role: 'alert' },
      t('error.shortcut', { message: state.shortcutError }))

  const failure = state.lastFailure
  // `role="alert"` announces its subtree, so it holds the text only: the actions
  // sit beside it, or a reader would hear the button labels as part of the news.
  const failureBlock = failure === null
    ? null
    : React.createElement('div', { className: 'drs-failure' },
      React.createElement('div', { className: 'drs-failure-head' },
        React.createElement('div', { className: 'drs-failure-text', role: 'alert' },
          React.createElement('span', { className: 'drs-failure-title' }, t('failure.title', {
            repo: failure.packageRelPath === ''
              ? failure.repoName
              : `${failure.repoName} › ${failure.packageRelPath}`,
            script: failure.script,
          })),
          failure.exitCode === null
            ? null
            : React.createElement('span', { className: 'drs-failure-exit' }, t('failure.exit', { code: failure.exitCode })),
        ),
        React.createElement('div', { className: 'drs-failure-actions' },
          React.createElement('button', {
            type: 'button',
            className: 'drs-btn',
            onClick: () => store.openLog(failure.runId),
          }, t('failure.viewOutput')),
          React.createElement('button', {
            type: 'button',
            className: 'drs-icon-btn',
            title: t('failure.dismiss'),
            'aria-label': t('failure.dismiss'),
            onClick: () => store.dismissFailure(),
          }, React.createElement('span', { 'aria-hidden': true }, '×')),
        ),
      ),
      failure.lastLine === null
        ? null
        : React.createElement('pre', { className: 'drs-failure-line' }, failure.lastLine),
    )

  const empty = renderEmpty(state, t, searching, query, chain)

  const orphanBlock = renderOrphans(state, t)

  const scriptSectionHead = target === null
    ? null
    : React.createElement('div', { className: 'drs-section-head', role: 'presentation' },
      React.createElement('span', { className: 'drs-section-toggle drs-section-static' },
        React.createElement('span', { className: 'drs-section-name' },
          target.packageRelPath === '' ? t('section.root') : target.packageRelPath),
        React.createElement('span', { className: 'drs-section-count' },
          t('section.scripts', { count: visibleScripts.length })),
      ),
    )

  const rowNodes: React.ReactNode[] = chain.map(row => renderRow({
    row,
    t,
    state,
    tabbable,
    focused,
    collapsed: collapsed && !searching,
    recents: visibleRecents,
    scripts: visibleScripts,
    onKeyDown: onRowKeyDown,
    onToggleCollapsed: toggleCollapsed,
    onLaunchRecent: launchRecent,
    onForgetRecent: forgetRecent,
    onLaunchScript: (pair) => {
      if (target !== null) launch(target.repoRelPath, pair.pkg, pair.script)
    },
  }))
  // The script section carries its own heading, inserted before its first row.
  const firstScript = rowNodes.findIndex(node => React.isValidElement(node)
    && (node.key as string | null)?.startsWith('script'))
  if (scriptSectionHead !== null && firstScript !== -1) rowNodes.splice(firstScript, 0, scriptSectionHead)

  const list = React.createElement('div', {
    ref: containerRef,
    className: 'drs-rows',
    role: 'group',
    'aria-label': t('title'),
  }, rowNodes)

  return React.createElement('div', { className: dialog ? 'drs-page drs-page-dialog' : 'drs-page' },
    React.createElement('div', { className: 'drs-scroll' },
      React.createElement('div', { className: 'drs-content' },
        heading,
        React.createElement('p', { className: 'drs-subtitle' }, t('subtitle')),
        toolbar,
        React.createElement('p', { className: 'drs-hint' }, t('hint.keyboard')),
        banner,
        shortcutError,
        failureBlock,
        orphanBlock,
        empty,
        list,
      ),
    ),
    pickerLayer,
  )
}

/** Build the tooltip text for one control, including its keycap. */
function capHint(label: string, keys: readonly string[]): string {
  return keys.length === 0 ? label : `${label} (${keys.join('')})`
}

/**
 * Render what a previous Host left running.
 *
 * Reaping is the one action here that kills something the user did not start in
 * this window, so a row is only actionable when every one of its processes was
 * re-verified; anything else is listed with the reason instead of a button.
 * @param state - the store snapshot.
 * @param t - translator.
 * @returns the block, or `null` when there is nothing to say.
 */
function renderOrphans(state: StoreState, t: Translate): React.ReactElement | null {
  if (!state.orphansLoaded || state.orphansUnavailable) return null
  if (state.orphans.length === 0 && state.orphanAdvisories.length === 0) return null
  const busy = new Set(state.orphansBusy)
  const actionable = state.orphans.filter(entry => entry.verified).map(entry => entry.id)
  const rows = state.orphans.map((entry) => {
    const label = `${entry.repoName}${entry.packageRelPath === '' ? '' : ` › ${entry.packageRelPath}`} · ${entry.script}`
    const pids = entry.pids.filter(pid => pid.alive).map(pid => pid.pid)
    const meta: string[] = []
    if (pids.length > 0) meta.push(t('orphan.pids', { pids: pids.join(', ') }))
    if (entry.ports.length > 0) meta.push(t('orphan.ports', { ports: entry.ports.join(', ') }))
    meta.push(agoText(formatAgo(entry.startedAt, Date.now()), t))
    return React.createElement('li', { key: entry.id, className: 'drs-orphan' },
      React.createElement('div', { className: 'drs-orphan-main' },
        React.createElement('span', { className: 'drs-orphan-name' }, label),
        React.createElement('span', { className: 'drs-orphan-meta' }, meta.join(' · ')),
        entry.blocked === null
          ? null
          : React.createElement('span', { className: 'drs-orphan-blocked' }, t(`orphan.blocked.${entry.blocked}`)),
      ),
      React.createElement('div', { className: 'drs-orphan-actions' },
        React.createElement('button', {
          type: 'button',
          className: 'drs-btn',
          disabled: !entry.verified || busy.has(entry.id),
          title: entry.verified ? t('orphan.reap') : t('orphan.notVerified'),
          onClick: () => { void store.reapOrphans([entry.id]) },
        }, busy.has(entry.id) ? t('orphan.reaping') : t('orphan.reap')),
        React.createElement('button', {
          type: 'button',
          className: 'drs-icon-btn',
          title: t('orphan.dismiss'),
          'aria-label': `${t('orphan.dismiss')} ${entry.script}`,
          onClick: () => { void store.dismissOrphan(entry.id) },
        }, React.createElement('span', { 'aria-hidden': true }, '×')),
      ),
    )
  })
  const advisories = state.orphanAdvisories.map(advisory =>
    React.createElement('li', { key: `port-${String(advisory.pid)}-${String(advisory.port)}`, className: 'drs-orphan' },
      React.createElement('div', { className: 'drs-orphan-main' },
        React.createElement('span', { className: 'drs-orphan-name' },
          t('orphan.advisory', { port: advisory.port, pid: advisory.pid })),
        React.createElement('span', { className: 'drs-orphan-meta' }, advisory.cwd ?? advisory.command),
      ),
    ))
  return React.createElement('div', { className: 'drs-orphans' },
    React.createElement('div', { className: 'drs-orphans-head' },
      React.createElement('span', { className: 'drs-orphans-title' },
        t('orphan.title', { count: state.orphans.length })),
      actionable.length > 1
        ? React.createElement('button', {
          type: 'button',
          className: 'drs-btn',
          disabled: state.orphansBusy.length > 0,
          onClick: () => { void store.reapOrphans(actionable) },
        }, t('orphan.reapAll'))
        : null,
    ),
    React.createElement('p', { className: 'drs-orphans-hint' }, t('orphan.hint')),
    React.createElement('ul', { className: 'drs-orphan-list' }, [...rows, ...advisories]),
  )
}

/** Render the one empty state that applies, if any. */
function renderEmpty(
  state: StoreState,
  t: Translate,
  searching: boolean,
  query: string,
  chain: readonly Row[],
): React.ReactElement | null {
  if (state.bootError !== null) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t(`error.${state.bootError}`)),
      React.createElement('button', {
        type: 'button',
        className: 'drs-btn drs-btn-primary',
        onClick: () => { void store.retryBootstrap() },
      }, t('action.retry')),
    )
  }
  if (!state.ready || state.scan === null) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t('empty.loading')),
    )
  }
  if (state.workspaces.length === 0) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t('empty.noWorkspace')),
      React.createElement('p', { className: 'drs-empty-hint' }, t('empty.noWorkspaceHint')),
    )
  }
  if (state.scan.repos.length === 0) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t('empty.noRepos')),
      React.createElement('p', { className: 'drs-empty-hint' }, t('empty.noReposHint')),
    )
  }
  if (chain.length === 0) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' },
        searching ? t('empty.noSearch', { query }) : t('empty.noScripts')),
    )
  }
  return null
}

/** Props one row renderer receives. */
interface RowRenderInput {
  readonly row: Row
  readonly t: Translate
  readonly state: StoreState
  readonly tabbable: string | null
  readonly focused: string | null
  readonly collapsed: boolean
  readonly recents: readonly ResolvedRecent[]
  readonly scripts: readonly ScriptPair[]
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLElement>, row: Row) => void
  readonly onToggleCollapsed: (next?: boolean) => void
  readonly onLaunchRecent: (entry: ResolvedRecent) => void
  readonly onForgetRecent: (entry: ResolvedRecent) => void
  readonly onLaunchScript: (pair: ScriptPair) => void
}

/** Render one row of the chain. */
function renderRow(input: RowRenderInput): React.ReactNode {
  const { row, t, state, tabbable } = input
  const key = rowKey(row)
  const tab = tabbable === key ? 0 : -1

  if (row.kind === 'recentGroup') {
    return React.createElement('div', { key, className: 'drs-section-head' },
      React.createElement('button', {
        type: 'button',
        className: 'drs-section-toggle',
        'data-row-key': key,
        tabIndex: tab,
        'aria-expanded': !input.collapsed,
        onClick: () => input.onToggleCollapsed(),
        onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => input.onKeyDown(event, row),
      },
      React.createElement('span', { className: 'drs-section-chevron', 'data-open': !input.collapsed },
        React.createElement(ChevronRight)),
      React.createElement('span', { className: 'drs-section-name' }, t('section.recent')),
      React.createElement('span', { className: 'drs-section-count' },
        t('section.scripts', { count: input.recents.length })),
      ),
    )
  }

  if (row.kind === 'recent') {
    const entry = input.recents.find(candidate => candidate.repoRelPath === row.repoRelPath
      && candidate.pkg.relPath === row.packageRelPath
      && candidate.script.name === row.script)
    if (entry === undefined) return null
    const running = isRunning(state, {
      repoRelPath: entry.repoRelPath,
      packageRelPath: entry.pkg.relPath,
      script: entry.script.name,
    })
    return React.createElement('div', {
      key,
      className: 'drs-row drs-row-recent',
      'data-row-key': key,
      'data-focused': input.focused === key,
      tabIndex: tab,
      'aria-label': `${entry.script.name} — ${entry.script.command}`,
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => input.onKeyDown(event, row),
    },
    // The run control leads the row, where the clock used to sit, so a recent
    // command can be launched from the same spot as one in the list below.
    React.createElement('button', {
      type: 'button',
      className: 'drs-run-btn',
      tabIndex: -1,
      disabled: running,
      title: running ? t('action.running') : `${t('action.run')} ${entry.script.name}`,
      'aria-label': `${t('action.run')} ${entry.script.name}`,
      onClick: (event: React.MouseEvent) => {
        event.stopPropagation()
        input.onLaunchRecent(entry)
      },
    }, running ? React.createElement('span', { className: 'drs-running-dot' }) : React.createElement(PlayGlyph)),
    React.createElement('span', { className: 'drs-row-main' },
      React.createElement('span', { className: 'drs-row-title' }, entry.script.name),
      React.createElement('span', { className: 'drs-row-command' },
        `${entry.pkg.relPath === '' ? 'root' : entry.pkg.relPath} · ${entry.script.command}`),
    ),
    // The clock moved beside the relative time it describes.
    React.createElement('span', { className: 'drs-row-when' },
      React.createElement('span', { className: 'drs-row-glyph' }, React.createElement(ClockGlyph)),
      React.createElement('span', { className: 'drs-row-ago' },
        agoText(formatAgo(entry.at, Date.now()), t)),
    ),
    React.createElement('span', { className: 'drs-badge' }, entry.repoName),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      tabIndex: -1,
      title: t('action.removeRecent'),
      'aria-label': `${t('action.removeRecent')} ${entry.script.name}`,
      onClick: (event: React.MouseEvent) => {
        event.stopPropagation()
        input.onForgetRecent(entry)
      },
    }, React.createElement(TrashGlyph)),
    )
  }

  // Control rows are drawn by the toolbar, not by this list renderer.
  if (row.kind === 'control') return null

  const pair = input.scripts.find(candidate => candidate.script.name === row.script)
  if (pair === undefined) return null
  const running = isRunning(state, row)
  const starting = !running && store.isStarting(key)
  return React.createElement('div', {
    key,
    className: 'drs-row',
    'data-row-key': key,
    'data-focused': input.focused === key,
    tabIndex: tab,
    'aria-label': `${pair.script.name} — ${pair.script.command}`,
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => input.onKeyDown(event, row),
  },
  React.createElement('button', {
    type: 'button',
    className: 'drs-run-btn',
    tabIndex: -1,
    disabled: running || starting,
    title: running ? t('action.running') : starting ? t('action.starting') : `${t('action.run')} ${pair.script.name}`,
    'aria-label': running
      ? `${t('action.running')} ${pair.script.name}`
      : starting ? `${t('action.starting')} ${pair.script.name}` : `${t('action.run')} ${pair.script.name}`,
    'aria-busy': starting,
    onClick: (event: React.MouseEvent) => {
      event.stopPropagation()
      input.onLaunchScript(pair)
    },
  }, running || starting
    ? React.createElement('span', { className: 'drs-running-dot' })
    : React.createElement(PlayGlyph)),
  React.createElement('span', { className: 'drs-row-main' },
    React.createElement('span', { className: 'drs-row-title' }, pair.script.name),
    React.createElement('span', { className: 'drs-row-command' },
      `${pair.pkg.relPath === '' ? 'root' : pair.pkg.relPath} · ${pair.script.command}`),
  ),
  )
}

/** One picker entry. */
interface PickerEntry {
  readonly key: string
  readonly label: string
  readonly detail: string
  readonly selected: boolean
  readonly onPick: () => void
}

/** Props of the picker layer. */
interface PickerProps {
  readonly t: Translate
  readonly kind: 'workspace' | 'repo'
  readonly options: readonly PickerEntry[]
  /** Viewport coordinates of the trigger's bottom-left corner. */
  readonly anchor: { readonly left: number; readonly top: number }
  readonly onClose: () => void
}

/**
 * A local dropdown anchored under the toolbar: a filter box and a list.
 *
 * It is not a portal, so it moves with the panel instead of covering the app;
 * the height is bounded and the list scrolls inside it.
 */
function Picker({ t, kind, options, anchor, onClose }: PickerProps): React.ReactElement {
  const [filter, setFilter] = React.useState('')
  const [active, setActive] = React.useState(0)
  const listRef = React.useRef<HTMLDivElement | null>(null)
  const inputRef = React.useRef<HTMLInputElement | null>(null)

  const needle = filter.trim().toLowerCase()
  const visible = needle === ''
    ? options
    : options.filter(option => option.label.toLowerCase().includes(needle)
      || option.detail.toLowerCase().includes(needle))

  React.useEffect(() => {
    inputRef.current?.focus()
  }, [])

  React.useEffect(() => {
    const element = listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
    element?.scrollIntoView({ block: 'nearest' })
  }, [active, filter])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => { document.removeEventListener('keydown', onKeyDown, true) }
  }, [onClose])

  const pick = (index: number): void => {
    const option = visible[index]
    if (option === undefined) return
    option.onPick()
  }

  return React.createElement(React.Fragment, null,
    React.createElement('div', {
      className: 'drs-picker-backdrop',
      onMouseDown: (event: React.MouseEvent) => {
        if (event.target === event.currentTarget) onClose()
      },
    }),
    React.createElement('div', {
      className: 'drs-picker',
      role: 'dialog',
      style: { left: anchor.left, top: anchor.top },
      'aria-label': kind === 'workspace' ? t('workspace.label') : t('picker.repo'),
    },
    React.createElement('div', { className: 'drs-picker-head' },
      React.createElement('input', {
        ref: inputRef,
        className: 'drs-picker-filter',
        type: 'text',
        value: filter,
        placeholder: kind === 'workspace' ? t('picker.filterWorkspace') : t('picker.filterRepo'),
        'aria-label': kind === 'workspace' ? t('picker.filterWorkspace') : t('picker.filterRepo'),
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
          setFilter(event.target.value)
          setActive(0)
        },
        onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setActive(index => Math.min(index + 1, visible.length - 1))
            return
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault()
            setActive(index => Math.max(index - 1, 0))
            return
          }
          if (event.key === 'Enter') {
            event.preventDefault()
            pick(active)
          }
        },
      }),
    ),
    React.createElement('div', {
      ref: listRef,
      className: 'drs-picker-list',
      role: 'listbox',
      'aria-label': kind === 'workspace' ? t('workspace.label') : t('picker.repo'),
    },
    visible.length === 0
      ? React.createElement('p', { className: 'drs-picker-empty' }, t('picker.noMatch'))
      : visible.map((option, index) => React.createElement('div', {
        key: option.key,
        className: 'drs-picker-row',
        role: 'option',
        'aria-selected': option.selected,
        'data-active': index === active,
        onMouseEnter: () => setActive(index),
        onClick: () => option.onPick(),
      },
      React.createElement(FolderGlyph),
      React.createElement('span', { className: 'drs-picker-name' }, option.label),
      React.createElement('span', { className: 'drs-picker-detail' }, option.detail),
      )),
    ),
    )
  )
}

/** Re-exported so the entry module can type its picker callbacks. */
export type { FocusTarget }
