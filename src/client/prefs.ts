/**
 * Browser-local preferences: the selected target per workspace, which commands
 * were run recently, whether the Recent group is collapsed, and whether the run
 * card is minimised.
 *
 * These are per-machine presentation choices, so they live in `localStorage`
 * rather than the Host; a private window or a full storage fails silently and
 * only costs the extras.
 */

import type { CardPosition } from './card-geometry.ts'

/** One recently launched command, keyed by repository and package path. */
export interface RecentEntry {
  readonly repoRelPath: string
  readonly packageRelPath: string
  readonly script: string
  readonly at: number
}

/** How many recent commands one workspace remembers. */
const MAX_RECENT = 12

/** The whole persisted document. */
/** One remembered picker selection. */
export interface StoredTarget {
  readonly repoRelPath: string
  readonly packageRelPath: string
}

interface Prefs {
  recent: Record<string, RecentEntry[]>
  minimized: boolean
  /** Workspace the panel opened last, so a restart reopens the same one. */
  lastRoot: string | null
  /** The package the panel was focused on, per workspace. */
  target: Record<string, StoredTarget>
  /** Whether the Recent group is collapsed, per workspace. */
  recentCollapsed: Record<string, boolean>
  /** Where the user last snapped the run card, or null to follow the header anchor. */
  cardPosition: CardPosition | null
}

const STORAGE_KEY = 'dsh-run-scripts:v1'

/** Read the document, tolerating absent or corrupt storage. */
function load(): Prefs {
  const empty: Prefs = {
    recent: {},
    minimized: false,
    lastRoot: null,
    target: {},
    recentCollapsed: {},
    cardPosition: null,
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return empty
    const parsed = JSON.parse(raw) as unknown
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return empty
    const record = parsed as Record<string, unknown>
    const target: Record<string, StoredTarget> = {}
    if (record.target !== null && typeof record.target === 'object' && !Array.isArray(record.target)) {
      for (const [root, value] of Object.entries(record.target as Record<string, unknown>)) {
        if (value === null || typeof value !== 'object') continue
        const entry = value as Record<string, unknown>
        if (typeof entry.repoRelPath !== 'string' || typeof entry.packageRelPath !== 'string') continue
        target[root] = { repoRelPath: entry.repoRelPath, packageRelPath: entry.packageRelPath }
      }
    }
    const recentCollapsed: Record<string, boolean> = {}
    if (record.recentCollapsed !== null && typeof record.recentCollapsed === 'object'
      && !Array.isArray(record.recentCollapsed)) {
      for (const [root, value] of Object.entries(record.recentCollapsed as Record<string, unknown>)) {
        if (value === true) recentCollapsed[root] = true
      }
    }
    const recent: Record<string, RecentEntry[]> = {}
    if (record.recent !== null && typeof record.recent === 'object' && !Array.isArray(record.recent)) {
      for (const [root, value] of Object.entries(record.recent as Record<string, unknown>)) {
        if (!Array.isArray(value)) continue
        const entries: RecentEntry[] = []
        for (const item of value) {
          if (item === null || typeof item !== 'object') continue
          const entry = item as Record<string, unknown>
          if (typeof entry.repoRelPath !== 'string') continue
          if (typeof entry.packageRelPath !== 'string') continue
          if (typeof entry.script !== 'string') continue
          entries.push({
            repoRelPath: entry.repoRelPath,
            packageRelPath: entry.packageRelPath,
            script: entry.script,
            at: typeof entry.at === 'number' ? entry.at : 0,
          })
        }
        recent[root] = entries
      }
    }
    let cardPosition: CardPosition | null = null
    if (record.cardPosition !== null && typeof record.cardPosition === 'object'
      && !Array.isArray(record.cardPosition)) {
      const parsedPosition = record.cardPosition as Record<string, unknown>
      if ((parsedPosition.side === 'left' || parsedPosition.side === 'right')
        && typeof parsedPosition.y === 'number' && Number.isFinite(parsedPosition.y)) {
        cardPosition = { side: parsedPosition.side, y: parsedPosition.y }
      }
    }
    return {
      recent,
      minimized: record.minimized === true,
      lastRoot: typeof record.lastRoot === 'string' && record.lastRoot !== '' ? record.lastRoot : null,
      target,
      recentCollapsed,
      cardPosition,
    }
  } catch {
    return empty
  }
}

/** Persist the document, ignoring a storage failure. */
function save(value: Prefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    /* private mode or quota: the extras simply do not stick */
  }
}

/** Read the package the panel was focused on in one workspace. */
export function selectedTarget(root: string): StoredTarget | null {
  return load().target[root] ?? null
}

/** Remember the package the panel is focused on in one workspace. */
export function setSelectedTarget(root: string, target: StoredTarget): void {
  const value = load()
  const current = value.target[root]
  if (current !== undefined
    && current.repoRelPath === target.repoRelPath
    && current.packageRelPath === target.packageRelPath) return
  value.target[root] = target
  save(value)
}

/** Read whether the Recent group is collapsed in one workspace. */
export function recentCollapsed(root: string): boolean {
  return load().recentCollapsed[root] === true
}

/** Remember whether the Recent group is collapsed in one workspace. */
export function setRecentCollapsed(root: string, collapsed: boolean): void {
  const value = load()
  if (collapsed) value.recentCollapsed[root] = true
  else delete value.recentCollapsed[root]
  save(value)
}

/** Read one workspace's recent commands, newest first. */
export function recentRuns(root: string): RecentEntry[] {
  return load().recent[root] ?? []
}

/** Record one launched command, de-duplicating by target. */
export function pushRecentRun(root: string, entry: Omit<RecentEntry, 'at'>): void {
  const value = load()
  const existing = value.recent[root] ?? []
  const kept = existing.filter(item => !(
    item.repoRelPath === entry.repoRelPath
    && item.packageRelPath === entry.packageRelPath
    && item.script === entry.script
  ))
  value.recent[root] = [{ ...entry, at: Date.now() }, ...kept].slice(0, MAX_RECENT)
  save(value)
}

/** Drop one recent command, leaving every other entry and every other workspace alone. */
export function removeRecentRun(root: string, entry: Omit<RecentEntry, 'at'>): void {
  const value = load()
  const existing = value.recent[root] ?? []
  const kept = existing.filter(item => !(
    item.repoRelPath === entry.repoRelPath
    && item.packageRelPath === entry.packageRelPath
    && item.script === entry.script
  ))
  if (kept.length === existing.length) return
  if (kept.length === 0) delete value.recent[root]
  else value.recent[root] = kept
  save(value)
}

/** Read the workspace the panel should reopen. */
export function lastWorkspace(): string | null {
  return load().lastRoot
}

/** Remember the workspace the user is working in. */
export function setLastWorkspace(root: string): void {
  const value = load()
  if (value.lastRoot === root) return
  value.lastRoot = root
  save(value)
}

/** Read the card's minimised flag. */
export function cardMinimized(): boolean {
  return load().minimized
}

/** Write the card's minimised flag. */
export function setCardMinimized(minimized: boolean): void {
  const value = load()
  value.minimized = minimized
  save(value)
}

/** Read where the user last snapped the run card. */
export function cardPosition(): CardPosition | null {
  return load().cardPosition
}

/** Remember where the user snapped the run card. */
export function setCardPosition(position: CardPosition): void {
  const value = load()
  const current = value.cardPosition
  if (current !== null && current.side === position.side && current.y === position.y) return
  value.cardPosition = { side: position.side, y: position.y }
  save(value)
}