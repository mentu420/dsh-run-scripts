/**
 * UI state the panel and the dialog share.
 *
 * The panel renders in two surfaces — the sidebar's main column and the modal
 * opened by the shortcut — and the user expects them to show the same package,
 * the same search word and the same Recent collapse state. Those three live
 * here so both surfaces read one document.
 *
 * Per-surface state stays in the component: the roving focus row, whether a
 * picker is open and where it is anchored are DOM-local, and syncing them across
 * two surfaces would put focus in a surface the user is not looking at.
 */
import type { Target } from './rows.ts'

/** The shared part of the panel's state. */
export interface PanelUiState {
  /** What the user typed into the script search. */
  readonly query: string
  /** The package both surfaces are focused on. */
  readonly target: Target | null
  /** Whether the Recent group is collapsed. */
  readonly collapsed: boolean
}

let state: PanelUiState = { query: '', target: null, collapsed: false }

const listeners = new Set<() => void>()

/** Read the current shared state. */
export function panelUi(): PanelUiState {
  return state
}

/** Subscribe to shared-state changes. */
export function subscribePanelUi(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Replace the shared state and notify both surfaces. */
function patch(next: Partial<PanelUiState>): void {
  const merged: PanelUiState = { ...state, ...next }
  if (merged.query === state.query
    && merged.target === state.target
    && merged.collapsed === state.collapsed) return
  state = merged
  for (const listener of [...listeners]) listener()
}

/** Set the script search text. */
export function setQuery(query: string): void {
  patch({ query })
}

/** Set the focused package. */
export function setTarget(target: Target | null): void {
  patch({ target })
}

/** Set whether the Recent group is collapsed. */
export function setCollapsed(collapsed: boolean): void {
  patch({ collapsed })
}

/**
 * Reset the shared state for a newly scanned workspace.
 *
 * Callers restore the persisted target and collapse state afterwards; this only
 * clears what belonged to the previous workspace, so the panel never shows one
 * workspace's query against another's scripts.
 * @param target - the target resolved for the new workspace.
 * @param collapsed - the collapse state stored for the new workspace.
 */
export function resetForWorkspace(target: Target | null, collapsed: boolean): void {
  patch({ query: '', target, collapsed })
}
