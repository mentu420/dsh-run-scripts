/**
 * Browser half: register the sidebar entry, the panel, the single run card,
 * the runtime dictionaries, and the global shortcut.
 *
 * Nothing here imports a Harness client package. React arrives from the
 * browser module table, and each service this file needs is described
 * structurally in `client/types.ts`, so a host refactor cannot silently change
 * what this plugin calls.
 */
import type { Context } from '@deepseek-ai/cordis'
import { PKG_NAME } from './route.ts'
import { HeaderAnchor } from './client/anchor.tsx'
import { RunScriptsCard } from './client/cards.tsx'
import { RunScriptsConfigPage } from './client/config-page.tsx'
import { RunScriptsIcon } from './client/icons.tsx'
import { EN, NS, ZH } from './client/locale.ts'
import { RunScriptsPanel } from './client/panel.tsx'
import { followShortcut } from './client/shortcut.ts'
import { store } from './client/store.ts'
import { installStyles } from './client/styles.ts'
import type {
  LayoutServiceLike, LocaleServiceLike, ShortcutCommandLike, ShortcutsServiceLike, SlotsServiceLike, Translate,
} from './client/types.ts'

/** Sidebar entry id; the same id keys the main panel. */
const PANEL_ID = 'run-scripts'
/** Shortcut command id. */
const SHORTCUT_ID = 'run-scripts.open'

/** Declared dependencies: without slots and locale this half registers nothing. */
export const inject = ['slots', 'locale']

/**
 * Default chord. `web:linux` is deliberately absent: the Web allowlist for
 * Linux admits only a fixed handful of combinations, and declaring an
 * inadmissible default makes `register()` throw for every profile.
 */
const DEFAULT_BINDING = { code: 'KeyR', modifiers: ['primary', 'shift'] as const }

/**
 * Mount the browser half.
 * @param ctx - this plugin's client context.
 */
export function apply(ctx: Context): void {
  const locale = ctx.get('locale') as LocaleServiceLike | undefined
  if (locale !== undefined) {
    ctx.effect(() => locale.register(NS, 'en', EN), 'run-scripts: locale en')
    ctx.effect(() => locale.register(NS, 'zh', ZH), 'run-scripts: locale zh')
  }
  const translate: Translate = locale === undefined
    ? (key: string) => key
    : locale.bind(NS)

  ctx.effect(() => installStyles(), 'run-scripts: styles')

  const slots = ctx.get('slots') as SlotsServiceLike | undefined
  if (slots === undefined) return

  slots.inject('sidebar.panellist', () => slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 20,
    label: () => translate('title'),
  }, RunScriptsIcon))

  slots.inject('main', () => slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
  }, RunScriptsPanel))

  slots.inject('conversation.session.header.corner', () => slots.register({
    name: 'conversation.session.header.corner',
  }, HeaderAnchor))

  // The plugin manager renders this on this bundle's own page, which is what a
  // marketplace listing calls "Configure".
  slots.inject('plugins.bundle.config', () => slots.register({
    name: 'plugins.bundle.config',
    key: PKG_NAME,
    locale: NS,
  }, RunScriptsConfigPage))

  slots.inject('shell.overlay', () => slots.register({
    name: 'shell.overlay',
    id: 'run-scripts-card',
    order: 10,
    locale: NS,
  }, RunScriptsCard))

  ctx.inject(['shortcuts', 'layout'], (scope) => {
    const shortcuts = scope.get('shortcuts') as ShortcutsServiceLike | undefined
    if (shortcuts === undefined) return
    const layout = scope.get('layout') as LayoutServiceLike | undefined
    const command: ShortcutCommandLike = {
      id: SHORTCUT_ID,
      label: () => translate('shortcut.open'),
      aliases: ['run scripts', 'scripts', 'run script'],
      defaults: {
        'desktop:macos': DEFAULT_BINDING,
        'desktop:windows': DEFAULT_BINDING,
        'desktop:linux': DEFAULT_BINDING,
        'web:macos': DEFAULT_BINDING,
        'web:windows': DEFAULT_BINDING,
      },
      // Fire from the composer and the terminal too: the panel is a navigation
      // target, and waiting for a non-input focus makes the shortcut feel dead.
      regions: ['page', 'editable', 'terminal'],
      modals: [],
      resolve: () => ({
        status: 'handled',
        run: () => {
          layout?.selectPanel(PANEL_ID)
          store.requestFocus()
        },
      }),
    }
    try {
      scope.effect(() => shortcuts.register(command), 'run-scripts: shortcut')
      scope.effect(() => followShortcut(shortcuts, SHORTCUT_ID), 'run-scripts: shortcut keys')
    } catch (error) {
      // A refused registration used to fail silently; surface it in the panel.
      store.setShortcutError(error instanceof Error ? error.message : String(error))
    }
  })
}