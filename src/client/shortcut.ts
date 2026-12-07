/**
 * The effective keycaps of the global shortcut, published to the panel.
 *
 * The shortcuts service owns rebinding, so the panel reads its catalog instead
 * of hard-coding a keycap: a user who rebinds the command sees the new keys.
 */
import type { ShortcutsServiceLike } from './types.ts'

const listeners = new Set<() => void>()
let keys: readonly string[] = []

/** Replace the published keycaps and notify mounted panels. */
export function setShortcutKeys(next: readonly string[]): void {
  if (next.length === keys.length && next.every((key, index) => key === keys[index])) return
  keys = next
  for (const listener of [...listeners]) listener()
}

/** Current keycaps; empty until the shortcut is registered. */
export function shortcutKeys(): readonly string[] {
  return keys
}

/** Subscribe to keycap changes. */
export function subscribeShortcutKeys(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * Follow the shortcuts catalog for one command id.
 * @param shortcuts - the client shortcuts service.
 * @param id - the command whose keycaps to publish.
 * @returns a disposer that stops following.
 */
export function followShortcut(shortcuts: ShortcutsServiceLike, id: string): () => void {
  const publish = (): void => {
    const row = shortcuts.catalog.getSnapshot().find(entry => entry.id === id)
    setShortcutKeys(row?.keys ?? [])
  }
  publish()
  return shortcuts.catalog.subscribe(publish)
}