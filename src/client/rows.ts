/**
 * The panel's keyboard row chain and the small pure helpers around it.
 *
 * The tree is one flat, ordered chain of rows: a Recent group header, its
 * recent commands, then every script of the selected target. The panel gives the
 * chain a roving tabindex — exactly one row is tabbable — and this module owns
 * the ordering and movement rules, so both are testable without a DOM.
 */
import type { PackageEntry, RepoEntry, ScriptEntry } from '../protocol.ts'
import type { RecentEntry } from './prefs.ts'

/** The toolbar controls, in the order they appear on screen. */
export type ControlId = 'workspace' | 'repo' | 'search'

/** One focusable row of the panel. */
export type Row =
  | { readonly kind: 'control'; readonly control: ControlId }
  | { readonly kind: 'recentGroup' }
  | {
    readonly kind: 'recent'
    readonly repoRelPath: string
    readonly packageRelPath: string
    readonly script: string
  }
  | {
    readonly kind: 'script'
    readonly repoRelPath: string
    readonly packageRelPath: string
    readonly script: string
  }

/** One script and the package that owns it. */
export interface ScriptPair {
  readonly pkg: PackageEntry
  readonly script: ScriptEntry
}

/** One recent command resolved back to the live scan. */
export interface ResolvedRecent extends ScriptPair {
  readonly repoRelPath: string
  readonly repoName: string
  readonly at: number
}

/** How many recent commands one workspace remembers. */
export const MAX_RECENT = 12

/** The target the panel is focused on: one package inside one repository. */
export interface Target {
  /** Path relative to the workspace root; empty when the root is the repository. */
  readonly repoRelPath: string
  /** Path relative to the repository root; empty for the root package. */
  readonly packageRelPath: string
}

/** Stable key of one target. */
export function targetKey(target: Target): string {
  return `${target.repoRelPath}\u0000${target.packageRelPath}`
}

/** Stable key of one row, used for focus bookkeeping and DOM lookup. */
export function rowKey(row: Row): string {
  switch (row.kind) {
    case 'control': return `control\u0000${row.control}`
    case 'recentGroup': return 'recentGroup'
    case 'recent': return `recent\u0000${row.repoRelPath}\u0000${row.packageRelPath}\u0000${row.script}`
    case 'script': return `script\u0000${row.repoRelPath}\u0000${row.packageRelPath}\u0000${row.script}`
  }
}

/**
 * Flatten a scan into the picker's options: every package of every repository.
 * @param repos - repositories in scan order.
 * @returns one target per package, root packages first inside their repository.
 */
export function targetsOf(repos: readonly RepoEntry[]): Target[] {
  const targets: Target[] = []
  for (const repo of repos) {
    for (const pkg of repo.packages) {
      targets.push({ repoRelPath: repo.relPath, packageRelPath: pkg.relPath })
    }
  }
  return targets
}

/** Display name of one target: the repository alone, or `repo › package`. */
export function targetLabel(target: Target, repos: readonly RepoEntry[]): string {
  const repo = repos.find(candidate => candidate.relPath === target.repoRelPath)
  const repoName = repo?.name ?? (target.repoRelPath === '' ? '.' : target.repoRelPath)
  if (target.packageRelPath === '') return repoName
  return `${repoName} › ${target.packageRelPath}`
}

/**
 * Find the package a target names, or answer `null` when it no longer exists.
 * @param target - the remembered selection.
 * @param repos - repositories in scan order.
 */
export function packageOf(target: Target, repos: readonly RepoEntry[]): PackageEntry | null {
  const repo = repos.find(candidate => candidate.relPath === target.repoRelPath)
  if (repo === undefined) return null
  return repo.packages.find(pkg => pkg.relPath === target.packageRelPath) ?? null
}

/**
 * Resolve a remembered target against the current scan.
 *
 * A workspace can change between sessions: a repository is removed, a package
 * renamed. Falling back to the first target keeps the panel usable instead of
 * rendering an empty list.
 * @param remembered - the stored selection, or `null`.
 * @param repos - repositories in scan order.
 * @returns the remembered target when it still exists, else the first one.
 */
export function resolveTarget(remembered: Target | null, repos: readonly RepoEntry[]): Target | null {
  if (remembered !== null && packageOf(remembered, repos) !== null) return remembered
  return targetsOf(repos)[0] ?? null
}

/** A relative age, already broken into the unit the copy layer phrases. */
export interface Ago {
  readonly unit: 'now' | 'minute' | 'hour' | 'day'
  readonly value: number
}

/**
 * Describe how long ago one instant was.
 * @param at - epoch milliseconds of the event.
 * @param now - epoch milliseconds to measure against.
 * @returns the largest whole unit that fits, never negative.
 */
export function formatAgo(at: number, now: number): Ago {
  const elapsed = Math.max(0, now - at)
  const seconds = Math.floor(elapsed / 1000)
  if (seconds < 60) return { unit: 'now', value: 0 }
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return { unit: 'minute', value: minutes }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { unit: 'hour', value: hours }
  return { unit: 'day', value: Math.floor(hours / 24) }
}

/** The toolbar controls, in visual order. */
export const CONTROLS: readonly ControlId[] = ['workspace', 'repo', 'search']

/** What the chain is built from. */
export interface ChainInput {
  /** The scripts of the selected target, already filtered by the search box. */
  readonly scripts: readonly ScriptPair[]
  /** Recent commands of the workspace, already filtered by the search box. */
  readonly recents: readonly ResolvedRecent[]
  /** Whether the Recent group is collapsed. */
  readonly recentsCollapsed: boolean
  /** The target the script rows belong to. */
  readonly target: Target | null
}

/** Build the ordered row chain for the current state. */
export function buildRowChain(input: ChainInput): Row[] {
  // The toolbar controls lead the chain so the arrows reach them too, instead of
  // making the user press a shortcut or Tab to get there.
  const rows: Row[] = CONTROLS.map(control => ({ kind: 'control', control }))
  if (input.recents.length > 0) {
    rows.push({ kind: 'recentGroup' })
    if (!input.recentsCollapsed) {
      for (const recent of input.recents) {
        rows.push({
          kind: 'recent',
          repoRelPath: recent.repoRelPath,
          packageRelPath: recent.pkg.relPath,
          script: recent.script.name,
        })
      }
    }
  }
  const target = input.target
  if (target !== null) {
    for (const pair of input.scripts) {
      rows.push({
        kind: 'script',
        repoRelPath: target.repoRelPath,
        packageRelPath: target.packageRelPath,
        script: pair.script.name,
      })
    }
  }
  return rows
}

/**
 * Move sideways inside the toolbar strip.
 * @param control - the control in focus.
 * @param delta - `1` right, `-1` left.
 * @returns the neighbour, or `null` at either end.
 */
export function stepControl(control: ControlId, delta: number): ControlId | null {
  const index = CONTROLS.indexOf(control)
  if (index === -1) return null
  return CONTROLS[index + delta] ?? null
}

/** Index of one row key, or `-1`. */
export function indexOfRow(chain: readonly Row[], key: string | null): number {
  if (key === null) return -1
  for (let index = 0; index < chain.length; index += 1) {
    const row = chain[index]
    if (row !== undefined && rowKey(row) === key) return index
  }
  return -1
}

/** Whether a row key exists in the chain; a stale focus key fails this test. */
export function hasRow(chain: readonly Row[], key: string | null): boolean {
  return indexOfRow(chain, key) !== -1
}

/**
 * Move one step along the chain without wrapping.
 * @param chain - the current ordered rows.
 * @param key - the row in focus, or `null` before the first focus.
 * @param delta - `1` forward, `-1` back.
 * @returns the neighbour, or `null` at either end (or for an unknown key).
 */
export function stepRow(chain: readonly Row[], key: string | null, delta: number): Row | null {
  const index = indexOfRow(chain, key)
  if (index === -1) return null
  return chain[index + delta] ?? null
}

/** First row of the chain, used when focus enters the tree. */
export function firstRow(chain: readonly Row[]): Row | null {
  return chain[0] ?? null
}

/** Last row of the chain, used by the End key. */
export function lastRow(chain: readonly Row[]): Row | null {
  return chain[chain.length - 1] ?? null
}

/**
 * Resolve the workspace's recent commands against the live scan.
 *
 * A recent command whose repository, package or script no longer exists is
 * dropped: it cannot be run, and showing it would only fail on activation.
 * @param recent - stored recent entries, newest first.
 * @param repos - repositories in scan order.
 * @param limit - most entries to return.
 */
export function resolveRecents(
  recent: readonly RecentEntry[],
  repos: readonly RepoEntry[],
  limit = MAX_RECENT,
): ResolvedRecent[] {
  const found: ResolvedRecent[] = []
  const seen = new Set<string>()
  for (const entry of recent) {
    if (found.length >= limit) break
    const repo = repos.find(candidate => candidate.relPath === entry.repoRelPath)
    if (repo === undefined) continue
    const pkg = repo.packages.find(candidate => candidate.relPath === entry.packageRelPath)
    if (pkg === undefined) continue
    const script = pkg.scripts.find(candidate => candidate.name === entry.script)
    if (script === undefined) continue
    const key = `${entry.repoRelPath}\u0000${entry.packageRelPath}\u0000${entry.script}`
    if (seen.has(key)) continue
    seen.add(key)
    found.push({
      repoRelPath: entry.repoRelPath,
      repoName: repo.name,
      pkg,
      script,
      at: entry.at,
    })
  }
  return found
}

/**
 * Filter scripts by a search query.
 * @param scripts - the target's scripts.
 * @param query - what the user typed; blank keeps everything.
 * @returns scripts whose name or command contains the query.
 */
export function filterScripts(scripts: readonly ScriptPair[], query: string): ScriptPair[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return [...scripts]
  return scripts.filter(pair => pair.script.name.toLowerCase().includes(needle)
    || pair.script.command.toLowerCase().includes(needle))
}

/**
 * Filter recent commands by the same query.
 * @param recents - resolved recent commands.
 * @param query - what the user typed; blank keeps everything.
 * @returns entries whose script, command or repository name matches.
 */
export function filterRecents(recents: readonly ResolvedRecent[], query: string): ResolvedRecent[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return [...recents]
  return recents.filter(entry => entry.script.name.toLowerCase().includes(needle)
    || entry.script.command.toLowerCase().includes(needle)
    || entry.repoName.toLowerCase().includes(needle))
}