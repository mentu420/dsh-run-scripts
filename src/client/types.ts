/** Structural views of the harness services this plugin uses at runtime. */

import type { RunSummary } from '../protocol.ts'

/** Translate function the locale service binds to one namespace. */
export type Translate = (key: string, params?: Record<string, unknown>) => string

/** Locale snapshot / subscription face. */
export interface LocaleServiceLike {
  register(ns: string, locale: string, dict: Record<string, string>): () => void
  bind(ns: string): Translate
  getSnapshot(): { readonly active: string; readonly revision: number }
  subscribe(listener: () => void): () => void
}

/** One lazy React component registration in a slot. */
export interface SlotRegisterOptions {
  readonly name: string
  readonly id?: string
  readonly key?: string
  readonly order?: number
  readonly label?: string | (() => string)
  readonly locale?: string
  readonly inject?: (...args: never[]) => Record<string, unknown>
}

/** Slot service face: inject a declaration, then register when it exists. */
export interface SlotsServiceLike {
  inject(owner: string, callback: () => () => void): () => void
  register(options: SlotRegisterOptions, component: unknown): () => void
}

/** Layout service face. */
export interface LayoutServiceLike {
  selectPanel(panelId: string): void
}

/** Keyboard command the shortcuts service accepts. */
export interface ShortcutCommandLike {
  readonly id: string
  readonly label: () => string
  readonly aliases: readonly string[]
  readonly defaults: Readonly<Record<string, { readonly code: string; readonly modifiers: readonly string[] }>>
  readonly regions: readonly ('page' | 'editable' | 'terminal')[]
  readonly modals: readonly string[]
  resolve(context: unknown): { status: 'handled'; run(): void } | { status: 'blocked'; reason: string } | { status: 'pass' }
}

/** One row of the live shortcut catalog. */
export interface ShortcutCatalogEntryLike {
  readonly id: string
  readonly keys: readonly string[]
}

/** Shortcut service face. */
export interface ShortcutsServiceLike {
  readonly platform: 'macos' | 'windows' | 'linux'
  readonly catalog: {
    getSnapshot(): readonly ShortcutCatalogEntryLike[]
    subscribe(listener: () => void): () => void
  }
  register(command: ShortcutCommandLike): () => void
  describeBinding(binding: unknown): { readonly keys: readonly string[] }
}

/** What the main-panel selector hook exposes to a plugin. */
export interface PanelInfoLike {
  readonly activePanelId: string | null
}

/** Layout service face, with the panel selector the focus commands need. */
export interface LayoutServiceLikeWithInfo extends LayoutServiceLike {
  readonly panelInfo: {
    getSnapshot(): PanelInfoLike
    subscribe(listener: () => void): () => void
  }
}

/** Session list snapshot the panel selects from. */
export interface SessionListSnapshotLike {
  readonly ids: readonly string[]
  readonly byId: Record<string, { readonly cwd?: string; readonly updatedAt: number }>
}

/** Selector the panel passes to the session hook; it returns one primitive. */
export type TranscriptSelector = (state: SessionListSnapshotLike) => string

/** Standard selector hook over the session list. */
export type UseSessions = (selector: (state: SessionListSnapshotLike) => unknown) => unknown

/** Standard selector hook over the workspace list. */
export type UseWorkspaces = (selector: (state: {
  readonly items: readonly { readonly workspaceId: string; readonly path: string; readonly title: string }[]
}) => unknown) => unknown

/** Props every slot component receives. */
export interface SlotStandardProps {
  readonly useSessions?: UseSessions
  readonly useWorkspaces?: UseWorkspaces
}

/** Props of a panel component registered with a locale namespace. */
export interface PanelProps extends SlotStandardProps {
  readonly t?: Translate
  /**
   * Which surface renders the panel.
   *
   * `page` is the sidebar's main column, `dialog` is the modal the shortcut
   * opens. Only the frame differs; the panel's contents are shared.
   */
  readonly surface?: 'page' | 'dialog'
}

/** Props of an icon component in the sidebar panel list. */
export interface PanelIconProps {
  readonly size?: number
  readonly active?: boolean
}

/**
 * What an outside consumer reads from the `runScripts` service.
 *
 * `ready` is false until the first `/state` answer arrived; a consumer must
 * treat the first ready snapshot as a baseline rather than as transitions.
 */
export interface RunScriptsFeedSnapshot {
  readonly ready: boolean
  readonly runs: readonly RunSummary[]
}

/**
 * The client service this package provides for other plugins (version 1).
 *
 * It is the seam `dsh-notify-plus` uses for run notifications: no second poll
 * against the Host route, and the consumer can open the exact run's log.
 */
export interface RunScriptsFeed {
  readonly version: 1
  getSnapshot(): RunScriptsFeedSnapshot
  subscribeFeed(listener: () => void): () => void
  revealRun(runId: string): boolean
}
