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
import type { CommandAction, CommandKey } from './client/shortcut.ts'
import { HeaderAnchor } from './client/anchor.tsx'
import { RunScriptsCard } from './client/cards.tsx'
import { RunScriptsConfigPage } from './client/config-page.tsx'
import { RunScriptsIcon } from './client/icons.tsx'
import { EN, NS, ZH } from './client/locale.ts'
import { RunScriptsPanel } from './client/panel.tsx'
import { registerCommands } from './client/shortcut.ts'
import { RunScriptsDialog } from './client/dialog.tsx'
import { RunScriptsLogOverlay } from './client/log.tsx'
import { store } from './client/store.ts'
import { installStyles } from './client/styles.ts'
import type {
  LayoutServiceLike, LayoutServiceLikeWithInfo, LocaleServiceLike, RunScriptsFeed, ShortcutsServiceLike,
  SlotsServiceLike, Translate,
} from './client/types.ts'

/** Sidebar entry id; the same id keys the main panel. */
const PANEL_ID = 'run-scripts'

/** Declared dependencies: without slots and locale this half registers nothing. */
export const inject = ['slots', 'locale']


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

  // The run table is polled for as long as the plugin is loaded. Binding this to
  // a surface's mount meant opening only the modal never started polling.
  ctx.effect(() => {
    store.attach()
    return () => { store.detach() }
  }, 'run-scripts: store')

  // Read-only seam for other client plugins (dsh-notify-plus uses it for run
  // notifications). A name collision only disables this seam: the panel, the
  // card and the routes keep working.
  try {
    const feed: RunScriptsFeed = {
      version: 1,
      getSnapshot: () => store.getFeedSnapshot(),
      subscribeFeed: listener => store.subscribeFeed(listener),
      revealRun: (runId) => {
        if (store.revealRun(runId)) return true
        // Successes are kept for a minute, failures for fifteen, so a click
        // after that cannot open a log. Take it to the panel instead.
        const layout = ctx.get('layout') as LayoutServiceLike | undefined
        try {
          layout?.selectPanel(PANEL_ID)
        } catch {
          /* navigation is additive */
        }
        return false
      },
    }
    ctx.reflect.provide('runScripts', feed)
  } catch (error) {
    console.warn('[run-scripts] runScripts service unavailable:', error)
  }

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

  slots.inject('shell.overlay', () => slots.register({
    name: 'shell.overlay',
    id: 'run-scripts-dialog',
    order: 20,
    locale: NS,
  }, RunScriptsDialog))

  slots.inject('shell.overlay', () => slots.register({
    name: 'shell.overlay',
    id: 'run-scripts-log',
    order: 30,
    locale: NS,
  }, RunScriptsLogOverlay))

  ctx.inject(['shortcuts', 'layout'], (scope) => {
    const shortcuts = scope.get('shortcuts') as ShortcutsServiceLike | undefined
    if (shortcuts === undefined) return
    const layout = scope.get('layout') as LayoutServiceLikeWithInfo | undefined

    /**
     * Answer whether one of this plugin's surfaces is on screen.
     *
     * The focus commands must not consume a chord the user pressed while looking
     * at something else, so both the modal and the sidebar page count.
     */
    const isSurfaceActive = (): boolean => store.getSnapshot().dialogOpen
      || layout?.panelInfo.getSnapshot().activePanelId === PANEL_ID

    /** Run one command's action. */
    const run = (action: CommandAction): void => {
      if (action === 'open') {
        store.toggleDialog()
        return
      }
      if (action === 'workspace') store.requestFocus('workspace')
      else if (action === 'repo') store.requestFocus('repo')
      else store.requestFocus('search')
    }

    const label = (key: CommandKey): string => translate(`shortcut.${key}`)

    // Register with the built-in chords first so the shortcuts work before the
    // first `/state` answer; re-register when the configuration differs.
    let dispose = registerCommands(
      { shortcuts, label, isSurfaceActive, run, reportError: message => store.setShortcutError(message) },
      null,
    )
    scope.effect(() => () => { dispose() }, 'run-scripts: shortcuts')

    scope.effect(() => {
      let applied = ''
      const sync = (): void => {
        const config = store.getSnapshot().shortcuts
        if (config === null) return
        const signature = `${config.panel}|${config.workspace}|${config.repo}|${config.search}`
        if (signature === applied) return
        applied = signature
        dispose()
        dispose = registerCommands(
          { shortcuts, label, isSurfaceActive, run, reportError: message => store.setShortcutError(message) },
          config,
        )
      }
      sync()
      const off = store.subscribe(sync)
      return () => { off() }
    }, 'run-scripts: configured shortcuts')
  })
}
