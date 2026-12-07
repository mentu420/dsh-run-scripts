/**
 * The panel's keyboard row model.
 *
 * The tree is one flat, ordered chain of rows: a repository header, then (when
 * open) each package header and its scripts. The panel gives the chain a roving
 * tabindex — exactly one row is tabbable — and this module owns the ordering and
 * the movement rules, so both are testable without a DOM.
 */
import type { RepoEntry } from '../protocol.ts'

/** One focusable row of the panel. */
export type Row =
  | { readonly kind: 'repo'; readonly repoRelPath: string }
  | { readonly kind: 'package'; readonly repoRelPath: string; readonly packageRelPath: string }
  | { readonly kind: 'script'; readonly repoRelPath: string; readonly packageRelPath: string; readonly script: string }

/** What the chain is built from. */
export interface ChainInput {
  /** Repositories in display order, already filtered by the search query. */
  readonly repos: readonly RepoEntry[]
  /** Repositories currently open. */
  readonly expandedRepos: readonly string[]
  /** Packages the user closed; packages default to open. */
  readonly collapsedPackages: readonly string[]
  /** While searching, every repository and package renders open. */
  readonly searching: boolean
}

/** Stable key of one package inside its repository. */
export function packageKey(repoRelPath: string, packageRelPath: string): string {
  return `${repoRelPath}\u0000${packageRelPath}`
}

/** Stable key of one row, used for focus bookkeeping and DOM lookup. */
export function rowKey(row: Row): string {
  switch (row.kind) {
    case 'repo': return `repo\u0000${row.repoRelPath}`
    case 'package': return `package\u0000${row.repoRelPath}\u0000${row.packageRelPath}`
    case 'script': return `script\u0000${row.repoRelPath}\u0000${row.packageRelPath}\u0000${row.script}`
  }
}

/** Build the ordered row chain for the current expansion state. */
export function buildRowChain(input: ChainInput): Row[] {
  const rows: Row[] = []
  for (const repo of input.repos) {
    rows.push({ kind: 'repo', repoRelPath: repo.relPath })
    const open = input.searching || input.expandedRepos.includes(repo.relPath)
    if (!open) continue
    const multiPackage = repo.packages.length > 1
    for (const pkg of repo.packages) {
      if (pkg.scripts.length === 0) continue
      const collapsed = !input.searching
        && input.collapsedPackages.includes(packageKey(repo.relPath, pkg.relPath))
      if (multiPackage) {
        rows.push({
          kind: 'package',
          repoRelPath: repo.relPath,
          packageRelPath: pkg.relPath,
        })
        if (collapsed) continue
      } else if (collapsed) {
        // A single-package repository renders no header, so a collapsed package
        // simply contributes nothing.
        continue
      }
      for (const script of pkg.scripts) {
        rows.push({
          kind: 'script',
          repoRelPath: repo.relPath,
          packageRelPath: pkg.relPath,
          script: script.name,
        })
      }
    }
  }
  return rows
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
  const target = chain[index + delta]
  return target ?? null
}

/** First row of the chain, used when focus enters the tree. */
export function firstRow(chain: readonly Row[]): Row | null {
  return chain[0] ?? null
}

/** Last row of the chain, used by the End key. */
export function lastRow(chain: readonly Row[]): Row | null {
  return chain[chain.length - 1] ?? null
}

/** Whether a row key exists in the chain; a stale focus key fails this test. */
export function hasRow(chain: readonly Row[], key: string | null): boolean {
  return indexOfRow(chain, key) !== -1
}