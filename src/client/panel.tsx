/**
 * The Run scripts panel: a workspace picker, a repository tree, one run control
 * per script, recent commands, and a keyboard model built on arrows.
 *
 * Keyboard model: the tree is one flat chain of rows (repository header, recent
 * command, package header, script) with a roving tabindex, so Tab enters and
 * leaves it once. Arrows move along the chain, Left/Right collapse and expand,
 * Enter runs a script or toggles a group, and Escape collapses the repository.
 */
import * as React from 'react'
import type { PackageEntry, RepoEntry, ScanResult, ScriptEntry } from '../protocol.ts'
import { ChevronDown, ChevronRight, EyeGlyph, PlayGlyph, TrashGlyph } from './icons.tsx'
import {
  buildRowChain, firstRow, hasRow, lastRow, packageKey, recentPairs, rowKey, stepRow,
  type Row, type ScriptPair,
} from './rows.ts'
import {
  hiddenRepos, lastWorkspace, recentRuns, removeRecentRun, setHiddenRepos, type RecentEntry,
} from './prefs.ts'
import { Dialog } from './dialog.tsx'
import { shortcutKeys, subscribeShortcutKeys } from './shortcut.ts'
import { store, type Notice, type StoreState } from './store.ts'
import type { PanelProps, Translate } from './types.ts'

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
    case 'finished':
      return t('status.lastResult', { script: notice.script, status: t(`status.${notice.status}`) })
  }
}

/** Answer whether one script currently executes. */
function isRunning(state: StoreState, row: Extract<Row, { kind: 'script' }>): boolean {
  return state.runs.some(run => run.status === 'running'
    && run.script === row.script
    && run.repoRelPath === row.repoRelPath
    && run.packageRelPath === row.packageRelPath)
}

/** Repositories matching a filter, with only the scripts that match. */
function filterRepos(scan: ScanResult | null, query: string): RepoEntry[] {
  if (scan === null) return []
  const needle = query.trim().toLowerCase()
  if (needle === '') return [...scan.repos]
  const matches = (value: string): boolean => value.toLowerCase().includes(needle)
  const repos: RepoEntry[] = []
  for (const repo of scan.repos) {
    const repoHit = matches(repo.name) || matches(repo.relPath)
    const packages: PackageEntry[] = []
    for (const pkg of repo.packages) {
      const pkgHit = matches(pkg.relPath) || matches(pkg.name)
        || (pkg.packageName !== null && matches(pkg.packageName))
      const scripts = repoHit || pkgHit
        ? pkg.scripts
        : pkg.scripts.filter(script => matches(script.name) || matches(script.command))
      if (scripts.length > 0) packages.push({ ...pkg, scripts })
    }
    if (packages.length > 0) repos.push({ ...repo, packages })
  }
  return repos
}

/** Every script of one repository, in visual order. */
function allScripts(repo: RepoEntry): ScriptPair[] {
  const rows: ScriptPair[] = []
  for (const pkg of repo.packages) for (const script of pkg.scripts) rows.push({ pkg, script })
  return rows
}

/** Panel component. */
export function RunScriptsPanel(props: PanelProps): React.ReactElement {
  const t: Translate = props.t ?? ((key: string) => key)
  const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot)
  const keys = React.useSyncExternalStore(subscribeShortcutKeys, shortcutKeys)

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
  const manageRef = React.useRef<HTMLButtonElement | null>(null)
  const autoOpened = React.useRef(false)
  const [query, setQuery] = React.useState('')
  const [expanded, setExpanded] = React.useState<readonly string[]>([])
  const [collapsedPackages, setCollapsedPackages] = React.useState<readonly string[]>([])
  const [hidden, setHidden] = React.useState<readonly string[]>([])
  const [focused, setFocused] = React.useState<string | null>(null)
  /**
   * Roving-focus ticket. The DOM focus effect below must run only when the
   * keyboard model explicitly moves focus; deriving it from `focused`/`chain`
   * made every keystroke in the search box steal focus into the list.
   */
  const [focusTicket, setFocusTicket] = React.useState(0)
  const pendingFocus = React.useRef<string | null>(null)
  const [managing, setManaging] = React.useState(false)

  React.useEffect(() => {
    store.attach()
    return () => { store.detach() }
  }, [])

  const root = state.root ?? state.workspaces[0]?.path ?? null

  React.useEffect(() => {
    if (root === null) return
    setHidden(hiddenRepos(root))
  }, [root])

  // A different workspace starts with its own expansion and focus state.
  React.useEffect(() => {
    autoOpened.current = false
    setExpanded([])
    setCollapsedPackages([])
    setFocused(null)
  }, [root])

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

  // Take focus when the global shortcut asks for it.
  React.useEffect(() => {
    if (state.focusRequest === 0) return
    const first = state.scan?.repos.find(repo => !hidden.includes(repo.relPath))
    if (first === undefined) return
    moveFocus(rowKey({ kind: 'repo', repoRelPath: first.relPath }))
  }, [state.focusRequest, state.scan, hidden])

  const repos = React.useMemo(() => filterRepos(state.scan, query), [state.scan, query])
  const searching = query.trim() !== ''
  const visibleRepos = React.useMemo(
    () => (searching ? repos : repos.filter(repo => !hidden.includes(repo.relPath))),
    [repos, hidden, searching],
  )
  const recent = React.useMemo(() => (root === null ? [] : recentRuns(root)), [root, state.recentRevision])
  const chain = React.useMemo(
    () => buildRowChain({
      repos: visibleRepos,
      expandedRepos: expanded,
      collapsedPackages,
      searching,
      recent,
    }),
    [visibleRepos, expanded, collapsedPackages, searching, recent],
  )
  const head = firstRow(chain)
  const tabbable = hasRow(chain, focused) ? focused : (head === null ? null : rowKey(head))
  const allRepos = state.scan?.repos ?? []
  const unhiddenCount = allRepos.filter(repo => !hidden.includes(repo.relPath)).length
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

  // Open exactly one repository the first time a scan arrives for this workspace.
  React.useEffect(() => {
    if (autoOpened.current) return
    const first = visibleRepos[0]
    if (first === undefined) return
    autoOpened.current = true
    setExpanded([first.relPath])
  }, [visibleRepos])

  // A focus key that no longer exists falls back to the chain's first row.
  React.useEffect(() => {
    if (focused === null || hasRow(chain, focused)) return
    const first = firstRow(chain)
    setFocused(first === null ? null : rowKey(first))
  }, [chain, focused])

  // Move DOM focus only for an explicit move: `focusTicket` changes, the data
  // does not. A filtered or collapsed list must never pull focus away from the
  // control the user is typing in.
  React.useEffect(() => {
    if (focusTicket === 0) return
    const key = pendingFocus.current
    if (key === null) return
    const container = containerRef.current
    if (container === null) return
    for (const element of container.querySelectorAll<HTMLElement>('[data-row-key]')) {
      if (element.dataset.rowKey !== key) continue
      element.focus()
      return
    }
  }, [focusTicket])

  /**
   * Move the roving focus and, once the row exists, the DOM focus with it.
   * @param key - the row to focus, or `null` to forget the current row.
   */
  const moveFocus = (key: string | null): void => {
    pendingFocus.current = key
    setFocused(key)
    setFocusTicket(ticket => ticket + 1)
  }

  /** Open or close one repository, keeping focus inside it. */
  const toggleRepo = (repo: RepoEntry, open?: boolean): void => {
    const next = open ?? !expanded.includes(repo.relPath)
    setExpanded(current => (next
      ? [...current.filter(item => item !== repo.relPath), repo.relPath]
      : current.filter(item => item !== repo.relPath)))
    if (!next) {
      moveFocus(rowKey({ kind: 'repo', repoRelPath: repo.relPath }))
      return
    }
    const child = chainAfter(repo, collapsedPackages, searching, recent)
    if (child !== null) moveFocus(child)
  }

  /** Open or close one package group. */
  const togglePackage = (repoRelPath: string, pkgRelPath: string, open?: boolean): void => {
    const key = packageKey(repoRelPath, pkgRelPath)
    const next = open ?? !collapsedPackages.includes(key)
    setCollapsedPackages(current => (next
      ? current.filter(item => item !== key)
      : [...current, key]))
    moveFocus(rowKey({ kind: 'package', repoRelPath, packageRelPath: pkgRelPath }))
  }

  /** Launch one script, ignoring a second request while the first is in flight. */
  const launch = (repoRelPath: string, pkg: PackageEntry, script: ScriptEntry): void => {
    if (root === null) return
    const key = rowKey({ kind: 'script', repoRelPath, packageRelPath: pkg.relPath, script: script.name })
    if (!store.beginStart(key)) return
    void store.run(
      { root, packageDir: pkg.dir, script: script.name },
      { repoRelPath, packageRelPath: pkg.relPath },
    ).finally(() => { store.endStart(key) })
  }

  /** Persist a new hidden set. */
  const commitHidden = (next: readonly string[]): void => {
    setHidden(next)
    if (root !== null) setHiddenRepos(root, next)
  }

  /** Hide one repository from the list and move focus to the next survivor. */
  const hideRepo = (repo: RepoEntry): void => {
    const remaining = visibleRepos.filter(candidate => candidate.relPath !== repo.relPath)
    const lost = focused !== null && focused.includes(`\u0000${repo.relPath}\u0000`)
      || focused === rowKey({ kind: 'repo', repoRelPath: repo.relPath })
    commitHidden([...hidden, repo.relPath])
    if (!lost) return
    const first = remaining[0]
    moveFocus(first === undefined ? null : rowKey({ kind: 'repo', repoRelPath: first.relPath }))
  }

  /** Handle every arrow/activation key for one row. */
  const onRowKeyDown = (event: React.KeyboardEvent<HTMLElement>, row: Row): void => {
    if (event.repeat) return
    const move = (delta: number): void => {
      const next = stepRow(chain, rowKey(row), delta)
      if (next !== null) moveFocus(rowKey(next))
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        move(1)
        return
      case 'ArrowUp':
        event.preventDefault()
        move(-1)
        return
      case 'Home': {
        event.preventDefault()
        const first = firstRow(chain)
        if (first !== null) moveFocus(rowKey(first))
        return
      }
      case 'End': {
        event.preventDefault()
        const last = lastRow(chain)
        if (last !== null) moveFocus(rowKey(last))
        return
      }
      case 'ArrowRight': {
        if (row.kind === 'repo') {
          event.preventDefault()
          const repo = visibleRepos.find(candidate => candidate.relPath === row.repoRelPath)
          if (repo !== undefined && !expanded.includes(repo.relPath)) toggleRepo(repo, true)
          else move(1)
          return
        }
        if (row.kind === 'package') {
          event.preventDefault()
          togglePackage(row.repoRelPath, row.packageRelPath, true)
        }
        return
      }
      case 'ArrowLeft': {
        if (row.kind === 'repo') {
          event.preventDefault()
          const repo = visibleRepos.find(candidate => candidate.relPath === row.repoRelPath)
          if (repo !== undefined) toggleRepo(repo, false)
          return
        }
        if (row.kind === 'package') {
          event.preventDefault()
          togglePackage(row.repoRelPath, row.packageRelPath, false)
          return
        }
        event.preventDefault()
        // A Recent row is a shortcut to a script further down: its parent is the
        // repository header, not the package that owns the script.
        if (row.kind === 'recent') {
          moveFocus(rowKey({ kind: 'repo', repoRelPath: row.repoRelPath }))
          return
        }
        {
          const repo = visibleRepos.find(candidate => candidate.relPath === row.repoRelPath)
          const multi = (repo?.packages.length ?? 0) > 1
          moveFocus(multi
            ? rowKey({ kind: 'package', repoRelPath: row.repoRelPath, packageRelPath: row.packageRelPath })
            : rowKey({ kind: 'repo', repoRelPath: row.repoRelPath }))
        }
        return
      }
      case 'Enter':
      case ' ': {
        event.preventDefault()
        if (row.kind === 'repo') {
          const repo = visibleRepos.find(candidate => candidate.relPath === row.repoRelPath)
          if (repo !== undefined) toggleRepo(repo)
          return
        }
        if (row.kind === 'package') {
          togglePackage(row.repoRelPath, row.packageRelPath)
          return
        }
        const repo = visibleRepos.find(candidate => candidate.relPath === row.repoRelPath)
        const pkg = repo?.packages.find(candidate => candidate.relPath === row.packageRelPath)
        const script = pkg?.scripts.find(candidate => candidate.name === row.script)
        if (pkg !== undefined && script !== undefined) launch(row.repoRelPath, pkg, script)
        return
      }
      case 'Escape': {
        if (row.kind === 'repo') return
        event.preventDefault()
        const repo = visibleRepos.find(candidate => candidate.relPath === row.repoRelPath)
        if (repo !== undefined) toggleRepo(repo, false)
        return
      }
      default:
    }
  }

  const heading = React.createElement('div', { className: 'drs-heading' },
    React.createElement('h1', null, t('title')),
    React.createElement('div', { className: 'drs-heading-actions' },
      keys.length === 0
        ? null
        : React.createElement('span', {
          className: 'drs-keyhint',
          title: t('shortcut.hint', { keys: keys.join('') }),
        }, keys.map((key, index) => React.createElement('kbd', { key: index }, key))),
      React.createElement('button', {
        type: 'button',
        className: 'drs-btn',
        disabled: state.scanning || root === null || state.bootError !== null,
        onClick: () => { void store.rescan() },
      }, state.scanning ? t('action.scanning') : t('action.rescan')),
    ),
  )

  const workspacePicker = React.createElement('div', { className: 'drs-toolbar' },
    state.workspaces.length > 1
      ? React.createElement('select', {
        className: 'drs-select',
        value: root ?? '',
        'aria-label': t('workspace.label'),
        onChange: (event: React.ChangeEvent<HTMLSelectElement>) => { void store.selectRoot(event.target.value) },
      }, state.workspaces.map(option => React.createElement('option', {
        key: option.path,
        value: option.path,
      }, option.title)))
      : React.createElement('span', { className: 'drs-workspace-name' },
        state.workspaces[0]?.title ?? t('workspace.label')),
    React.createElement('button', {
      ref: manageRef,
      type: 'button',
      className: 'drs-btn',
      title: t('action.manage'),
      disabled: allRepos.length === 0,
      'aria-label': `${t('action.manage')} (${String(unhiddenCount)}/${String(allRepos.length)})`,
      onClick: () => setManaging(true),
    },
    React.createElement(EyeGlyph),
    React.createElement('span', null, `${t('repositories.label')} (${String(unhiddenCount)}/${String(allRepos.length)})`)),
    hidden.length > 0
      ? React.createElement('span', { className: 'drs-hidden-count' },
        t('hint.hidden', { count: hidden.length }))
      : null,
  )

  const toolbar = React.createElement('div', { className: 'drs-toolbar' },
    React.createElement('input', {
      className: 'drs-search',
      type: 'search',
      value: query,
      placeholder: t('search.placeholder'),
      'aria-label': t('search.placeholder'),
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => setQuery(event.target.value),
      onFocus: () => setFocused(null),
      onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          setQuery('')
          return
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          const first = firstRow(chain)
          if (first !== null) moveFocus(rowKey(first))
        }
      },
    }),
    React.createElement('div', { className: 'drs-toolbar-spacer' }),
    React.createElement('button', {
      type: 'button',
      className: 'drs-btn',
      onClick: () => setExpanded(visibleRepos.map(repo => repo.relPath)),
    }, t('action.expandAll')),
    React.createElement('button', {
      type: 'button',
      className: 'drs-btn',
      onClick: () => {
        setExpanded([])
        moveFocus(visibleRepos[0] === undefined
          ? null
          : rowKey({ kind: 'repo', repoRelPath: visibleRepos[0].relPath }))
      },
    }, t('action.collapseAll')),
  )

  const stats = state.scan === null
    ? null
    : React.createElement('p', { className: 'drs-stats' }, t('stats', {
      repos: state.scan.stats.repos,
      packages: state.scan.stats.packages,
      scripts: state.scan.stats.scripts,
    }))

  const truncated = state.scan !== null && state.scan.truncated
    ? React.createElement('p', { className: 'drs-warning' }, t('stats.truncated'))
    : null

  const warnings = state.scan !== null && state.scan.warnings.length > 0
    ? React.createElement('ul', { className: 'drs-warning drs-warning-list' },
      state.scan.warnings.slice(0, 4).map((warning, index) => React.createElement('li', { key: index }, warning)),
      state.scan.warnings.length > 4
        ? React.createElement('li', { key: 'more' }, `+${String(state.scan.warnings.length - 4)}`)
        : null,
    )
    : null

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
  const failureBlock = failure === null
    ? null
    : React.createElement('div', { className: 'drs-failure', role: 'alert' },
      React.createElement('div', { className: 'drs-failure-head' },
        React.createElement('span', { className: 'drs-failure-title' }, t('failure.title', {
          repo: failure.packageRelPath === ''
            ? failure.repoName
            : `${failure.repoName} › ${failure.packageRelPath}`,
          script: failure.script,
        })),
        failure.exitCode === null
          ? null
          : React.createElement('span', { className: 'drs-failure-exit' }, t('failure.exit', { code: failure.exitCode })),
        React.createElement('button', {
          type: 'button',
          className: 'drs-icon-btn',
          title: t('failure.dismiss'),
          'aria-label': t('failure.dismiss'),
          onClick: () => store.dismissFailure(),
        }, React.createElement('span', { 'aria-hidden': true }, '×')),
      ),
      failure.lastLine === null
        ? null
        : React.createElement('pre', { className: 'drs-failure-line' }, failure.lastLine),
    )

  const scanError = state.scanError !== null
    ? React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t(`error.${state.scanError}`)),
      React.createElement('button', {
        type: 'button',
        className: 'drs-btn drs-btn-primary',
        onClick: () => { void store.rescan() },
      }, t('action.retry')),
    )
    : null

  const empty = scanError === null
    ? renderEmpty(state, t, searching, query, visibleRepos)
    : null

  const tree = React.createElement('div', {
    ref: containerRef,
    className: 'drs-repos',
    role: 'group',
    'aria-label': t('repositories.label'),
  }, renderRows({
    repos: visibleRepos,
    chain,
    tabbable,
    expanded,
    collapsedPackages,
    searching,
    state,
    t,
    recents: recent,
    focused,
    onToggleRepo: toggleRepo,
    onTogglePackage: togglePackage,
    onKeyDown: onRowKeyDown,
    onLaunch: launch,
    onHide: hideRepo,
    onRemoveRecent: (entry) => {
      if (root === null) return
      removeRecentRun(root, {
        repoRelPath: entry.repoRelPath,
        packageRelPath: entry.packageRelPath,
        script: entry.script,
      })
      store.bumpRecent()
    },
  }))

  const dialog = managing
    ? React.createElement(Dialog, {
      title: t('repositories.label'),
      t,
      onClose: () => setManaging(false),
      returnFocusTo: manageRef.current,
      children: null,
    },
    React.createElement('div', { className: 'drs-dialog-actions' },
      React.createElement('button', {
        type: 'button',
        className: 'drs-btn',
        onClick: () => commitHidden([]),
      }, t('action.showAll')),
      React.createElement('button', {
        type: 'button',
        className: 'drs-btn',
        onClick: () => commitHidden(allRepos.map(repo => repo.relPath)),
      }, t('action.hideAll')),
    ),
    React.createElement('div', { className: 'drs-dialog-list' },
      allRepos.map(repo => React.createElement('label', {
        key: repo.relPath,
        className: 'drs-dialog-row',
      },
      React.createElement('input', {
        type: 'checkbox',
        checked: !hidden.includes(repo.relPath),
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
          commitHidden(event.target.checked
            ? hidden.filter(item => item !== repo.relPath)
            : [...hidden, repo.relPath])
        },
      }),
      React.createElement('span', { className: 'drs-dialog-name' }, repo.name),
      React.createElement('span', { className: 'drs-dialog-path' }, repo.relPath === '' ? '.' : repo.relPath),
      )),
    ),
    React.createElement('div', { className: 'drs-dialog-footer' },
      React.createElement('button', {
        type: 'button',
        className: 'drs-btn drs-btn-primary',
        onClick: () => setManaging(false),
      }, t('dialog.close')),
    ),
    )
    : null

  return React.createElement('div', { className: 'drs-page' },
    React.createElement('div', { className: 'drs-scroll' },
      React.createElement('div', { className: 'drs-content' },
        heading,
        React.createElement('p', { className: 'drs-subtitle' }, t('subtitle')),
        React.createElement('p', { className: 'drs-hint' }, t('hint.keyboard')),
        workspacePicker,
        toolbar,
        stats,
        truncated,
        warnings,
        banner,
        shortcutError,
        failureBlock,
        scanError,
        empty,
        tree,
      ),
    ),
    dialog,
  )
}

/** First row that appears when a repository opens. */
function chainAfter(
  repo: RepoEntry,
  collapsedPackages: readonly string[],
  searching: boolean,
  recent: readonly RecentEntry[],
): string | null {
  // The Recent block is the first thing an open repository shows, so it owns the
  // first focus slot when it has entries.
  if (!searching) {
    const first = recentPairs(repo, recent)[0]
    if (first !== undefined) {
      return rowKey({
        kind: 'recent',
        repoRelPath: repo.relPath,
        packageRelPath: first.pkg.relPath,
        script: first.script.name,
      })
    }
  }
  const multi = repo.packages.length > 1
  for (const pkg of repo.packages) {
    if (pkg.scripts.length === 0) continue
    const collapsed = !searching && collapsedPackages.includes(packageKey(repo.relPath, pkg.relPath))
    if (multi) {
      return rowKey({ kind: 'package', repoRelPath: repo.relPath, packageRelPath: pkg.relPath })
    }
    if (collapsed) continue
    const script = pkg.scripts[0]
    if (script !== undefined) {
      return rowKey({
        kind: 'script',
        repoRelPath: repo.relPath,
        packageRelPath: pkg.relPath,
        script: script.name,
      })
    }
  }
  return null
}

/** Render the one empty state that applies, if any. */
function renderEmpty(
  state: StoreState,
  t: Translate,
  searching: boolean,
  query: string,
  shown: readonly RepoEntry[],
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
  if (!state.ready) {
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
  if (state.scan === null) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t('empty.loading')),
    )
  }
  if (searching && shown.length === 0) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t('empty.noSearch', { query })),
    )
  }
  if (state.scan.repos.length === 0) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t('empty.noRepos')),
      React.createElement('p', { className: 'drs-empty-hint' }, t('empty.noReposHint')),
    )
  }
  if (shown.length === 0) {
    return React.createElement('div', { className: 'drs-empty' },
      React.createElement('p', { className: 'drs-empty-title' }, t('repositories.empty')),
    )
  }
  return null
}

/** Props of the row renderer. */
interface RenderRowsInput {
  readonly repos: readonly RepoEntry[]
  readonly chain: readonly Row[]
  readonly tabbable: string | null
  readonly expanded: readonly string[]
  readonly collapsedPackages: readonly string[]
  readonly searching: boolean
  readonly state: StoreState
  readonly t: Translate
  readonly recents: readonly RecentEntry[]
  readonly focused: string | null
  readonly onToggleRepo: (repo: RepoEntry, open?: boolean) => void
  readonly onTogglePackage: (repoRelPath: string, pkgRelPath: string, open?: boolean) => void
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLElement>, row: Row) => void
  readonly onLaunch: (repoRelPath: string, pkg: PackageEntry, script: ScriptEntry) => void
  readonly onHide: (repo: RepoEntry) => void
  readonly onRemoveRecent: (entry: RecentEntry) => void
}

/** Render every visible repository with its groups and scripts. */
function renderRows(input: RenderRowsInput): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  const t = input.t
  for (const repo of input.repos) {
    const repoRow: Row = { kind: 'repo', repoRelPath: repo.relPath }
    const repoKeyValue = rowKey(repoRow)
    const open = input.searching || input.expanded.includes(repo.relPath)
    const count = allScripts(repo).length
    const showRecents = open && !input.searching
    const recents = showRecents ? recentPairs(repo, input.recents) : []
    const bodyId = `drs-repo-body-${repo.relPath === '' ? 'root' : repo.relPath.replace(/[^\w-]+/gu, '-')}`

    nodes.push(React.createElement('div', { key: `repo-${repo.relPath}`, className: 'drs-repo' },
      React.createElement('div', { className: 'drs-repo-head' },
        React.createElement('div', {
          role: 'button',
          className: 'drs-repo-toggle',
          'data-row-key': repoKeyValue,
          tabIndex: input.tabbable === repoKeyValue ? 0 : -1,
          'aria-expanded': open,
          'aria-controls': bodyId,
          onClick: () => input.onToggleRepo(repo),
          onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => input.onKeyDown(event, repoRow),
        },
        React.createElement('span', { className: 'drs-chevron', 'data-open': open },
          React.createElement(ChevronRight)),
        React.createElement('span', { className: 'drs-repo-title' },
          React.createElement('span', { className: 'drs-repo-name' }, repo.name),
          React.createElement('span', { className: 'drs-repo-meta' }, repo.relPath === '' ? '.' : repo.relPath),
        ),
        React.createElement('span', { className: 'drs-repo-count' }, String(count)),
        ),
        input.searching
          ? null
          : React.createElement('button', {
            type: 'button',
            className: 'drs-icon-btn',
            tabIndex: -1,
            title: t('action.removeRepo'),
            'aria-label': `${t('action.removeRepo')} ${repo.name}`,
            onClick: () => input.onHide(repo),
          }, React.createElement(TrashGlyph)),
      ),
      open
        ? React.createElement('div', { id: bodyId, className: 'drs-repo-body' },
          recents.length > 0
            ? React.createElement('div', { className: 'drs-recent' },
              React.createElement('p', { className: 'drs-recent-title' }, t('section.recent')),
              recents.map(item => renderRecentRow(input, repo, item)),
            )
            : null,
          renderPackages(input, repo),
        )
        : null,
    ))
  }
  return nodes
}

/** Render one repository's package groups. */
function renderPackages(input: RenderRowsInput, repo: RepoEntry): React.ReactNode[] {
  const groups: React.ReactNode[] = []
  const multi = repo.packages.length > 1
  for (const pkg of repo.packages) {
    if (pkg.scripts.length === 0) continue
    const key = packageKey(repo.relPath, pkg.relPath)
    const collapsed = !input.searching && input.collapsedPackages.includes(key)
    const packageRow: Row = { kind: 'package', repoRelPath: repo.relPath, packageRelPath: pkg.relPath }
    const packageKeyValue = rowKey(packageRow)
    const rows = collapsed ? [] : pkg.scripts.map((script) => {
      const scriptRow: Row = {
        kind: 'script',
        repoRelPath: repo.relPath,
        packageRelPath: pkg.relPath,
        script: script.name,
      }
      return renderScriptRow(input, repo, pkg, script, scriptRow)
    })
    groups.push(React.createElement('div', { key: pkg.relPath, className: 'drs-pkg' },
      multi
        ? React.createElement('div', {
          role: 'button',
          className: 'drs-pkg-head',
          'data-row-key': packageKeyValue,
          tabIndex: input.tabbable === packageKeyValue ? 0 : -1,
          'aria-expanded': !collapsed,
          onClick: () => input.onTogglePackage(repo.relPath, pkg.relPath),
          onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => input.onKeyDown(event, packageRow),
        },
        React.createElement('span', { className: 'drs-pkg-chevron', 'data-open': !collapsed },
          collapsed ? React.createElement(ChevronRight) : React.createElement(ChevronDown)),
        React.createElement('span', { className: 'drs-pkg-name' },
          pkg.relPath === '' ? pkg.packageName ?? input.t('section.root') : pkg.relPath),
        React.createElement('span', { className: 'drs-pkg-count' }, String(pkg.scripts.length)),
        )
        : null,
      rows,
    ))
  }
  if (groups.length === 0) {
    groups.push(React.createElement('p', { key: 'empty', className: 'drs-empty-hint' }, input.t('empty.noScripts')))
  }
  return groups
}

/** Render one script row: run control, name, and command preview. */
function renderScriptRow(
  input: RenderRowsInput,
  repo: RepoEntry,
  pkg: PackageEntry,
  script: ScriptEntry,
  row: Extract<Row, { kind: 'script' }>,
): React.ReactElement {
  const { t, state } = input
  const key = rowKey(row)
  const running = isRunning(state, row)
  const starting = !running && store.isStarting(key)
  return React.createElement('div', {
    key,
    className: 'drs-script',
    'data-row-key': key,
    'data-focused': input.focused === key,
    tabIndex: input.tabbable === key ? 0 : -1,
    'aria-label': `${script.name} — ${script.command}`,
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => input.onKeyDown(event, row),
  },
  React.createElement('button', {
    type: 'button',
    className: 'drs-run-btn',
    tabIndex: -1,
    disabled: running || starting,
    title: running ? t('action.running') : starting ? t('action.starting') : `${t('action.run')} ${script.name}`,
    'aria-label': running
      ? `${t('action.running')} ${script.name}`
      : starting ? `${t('action.starting')} ${script.name}` : `${t('action.run')} ${script.name}`,
    'aria-busy': starting,
    onClick: (event: React.MouseEvent) => {
      event.stopPropagation()
      input.onLaunch(repo.relPath, pkg, script)
    },
  }, running || starting
    ? React.createElement('span', { className: 'drs-running-dot' })
    : React.createElement(PlayGlyph)),
  React.createElement('span', { className: 'drs-script-main' },
    React.createElement('span', { className: 'drs-script-name' }, script.name),
    React.createElement('span', { className: 'drs-script-command' }, script.command),
  ),
  )
}

/** Render one recent command with its own delete control. */
function renderRecentRow(
  input: RenderRowsInput,
  repo: RepoEntry,
  item: ScriptPair,
): React.ReactElement {
  const { t, state } = input
  const row: Extract<Row, { kind: 'recent' }> = {
    kind: 'recent',
    repoRelPath: repo.relPath,
    packageRelPath: item.pkg.relPath,
    script: item.script.name,
  }
  const key = rowKey(row)
  const running = isRunning(state, {
    kind: 'script',
    repoRelPath: repo.relPath,
    packageRelPath: item.pkg.relPath,
    script: item.script.name,
  })
  return React.createElement('div', {
    key,
    className: 'drs-script drs-script-recent',
    'data-row-key': key,
    'data-focused': input.focused === key,
    tabIndex: input.tabbable === key ? 0 : -1,
    'aria-label': `${item.script.name} — ${item.script.command}`,
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => input.onKeyDown(event, row),
  },
  React.createElement('button', {
    type: 'button',
    className: 'drs-run-btn',
    tabIndex: -1,
    disabled: running,
    title: running ? t('action.running') : `${t('action.run')} ${item.script.name}`,
    'aria-label': `${t('action.run')} ${item.script.name}`,
    onClick: () => input.onLaunch(repo.relPath, item.pkg, item.script),
  }, running
    ? React.createElement('span', { className: 'drs-running-dot' })
    : React.createElement(PlayGlyph)),
  React.createElement('span', { className: 'drs-script-main' },
    React.createElement('span', { className: 'drs-script-name' }, item.script.name),
    React.createElement('span', { className: 'drs-script-command' },
      item.pkg.relPath === '' ? item.pkg.name : item.pkg.relPath),
  ),
  React.createElement('button', {
    type: 'button',
    className: 'drs-icon-btn',
    tabIndex: -1,
    title: t('action.removeRecent'),
    'aria-label': `${t('action.removeRecent')} ${item.script.name}`,
    onClick: () => input.onRemoveRecent({
      repoRelPath: repo.relPath,
      packageRelPath: item.pkg.relPath,
      script: item.script.name,
      at: 0,
    }),
  }, React.createElement(TrashGlyph)),
  )
}