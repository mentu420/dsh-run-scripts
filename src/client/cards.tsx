/**
 * The single run card.
 *
 * One card holds every running script; a script leaves the card as soon as it
 * stops, and the card disappears as soon as it has neither a row nor a notice
 * to show. It is pinned to the conversation's top-right: the header-corner
 * anchor supplies that edge, so the card follows the right column opening and
 * closing without measuring anything the plugin does not own.
 */
import * as React from 'react'
import type { RunSummary } from '../protocol.ts'
import {
  CloseGlyph, LogGlyph, MinimizeGlyph, PreviewGlyph, RestartGlyph, RestoreGlyph, RunScriptsIcon,
} from './icons.tsx'
import { store } from './store.ts'
import type { PanelProps, Translate } from './types.ts'

/** How long a finished/failed line stays in the card header. */
const NOTICE_MS = 8000

/** Clearance below the corner anchor: the conversation's tab strip plus a gap. */
const HEADER_STRIP = 64

/** Answer whether the pointer's platform uses the Command key. */
function usesCommandKey(): boolean {
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return /Macintosh|Mac OS X/iu.test(agent)
}

/** Inline geometry for the card: anchored to the conversation header, else the frame's top-right. */
function cardStyle(anchor: { top: number; bottom: number; right: number } | null): React.CSSProperties {
  if (anchor === null) {
    return { top: 'calc(var(--dsh-frame-overlay-top, 20px) + 88px)', right: '12px' }
  }
  const viewport = typeof window === 'undefined' ? 0 : window.innerWidth
  return {
    top: `${String(Math.round(anchor.bottom + HEADER_STRIP))}px`,
    right: `${String(Math.max(12, Math.round(viewport - anchor.right)))}px`,
  }
}

/** One row of the card. */
function renderRow(run: RunSummary, t: Translate, commandKey: boolean): React.ReactElement {
  const title = run.repoName === '' ? run.script : `${run.repoName} · ${run.script}`
  const subtitle = run.packageRelPath === '' ? run.command : `${run.command} · ${run.packageRelPath}`
  const hint = t('preview.hint', { modifier: commandKey ? '⌘' : 'Ctrl' })
  return React.createElement('div', { key: run.id, className: 'drs-card-row' },
    React.createElement('span', { className: 'drs-dot', 'aria-hidden': true }),
    React.createElement('span', { className: 'drs-card-row-main' },
      React.createElement('span', { className: 'drs-card-row-title' }, title),
      React.createElement('span', { className: 'drs-card-row-sub' }, subtitle),
    ),
    React.createElement('button', {
      type: 'button',
      className: 'drs-preview-btn',
      disabled: run.previewUrl === null,
      title: run.previewUrl === null ? t('preview.missing') : `${run.previewUrl} — ${hint}`,
      'aria-label': run.previewUrl === null
        ? t('preview.missing')
        : `${t('action.preview')} ${run.script}: ${run.previewUrl}`,
      onClick: () => {
        if (run.previewUrl === null) return
        window.open(run.previewUrl, '_blank', 'noopener,noreferrer')
      },
    }, run.previewUrl === null
      ? React.createElement(PreviewGlyph)
      : React.createElement(React.Fragment, null,
        React.createElement(PreviewGlyph),
        React.createElement('span', { className: 'drs-preview-url' }, previewLabel(run.previewUrl)))),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      // A disabled control cannot be focused, so its title has to say why.
      disabled: run.outputLines === 0,
      title: run.outputLines === 0 ? t('log.empty') : t('action.log'),
      'aria-label': run.outputLines === 0 ? t('log.empty') : `${t('action.log')} ${run.script}`,
      onClick: () => store.openLog(run.id),
    }, React.createElement(LogGlyph)),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      title: t('action.restart'),
      'aria-label': `${t('action.restart')} ${run.script}`,
      onClick: () => { void store.restart(run) },
    }, React.createElement(RestartGlyph)),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      title: t('action.close'),
      'aria-label': `${t('action.close')} ${run.script}`,
      onClick: () => { void store.close(run.id) },
    }, React.createElement(CloseGlyph)),
  )
}

/** Shorten a URL for the card without hiding which port it uses. */
function previewLabel(url: string): string {
  try {
    const parsed = new URL(url)
    const port = parsed.port === '' ? '' : `:${parsed.port}`
    return `${parsed.hostname}${port}`
  } catch {
    return url
  }
}

/** Floating card component. */
export function RunScriptsCard(props: PanelProps): React.ReactElement | null {
  const t: Translate = props.t ?? ((key: string) => key)
  const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot)

  React.useEffect(() => {
    store.attach()
    return () => { store.detach() }
  }, [])

  const notice = state.notice
  const noticeAt = notice?.at ?? 0

  React.useEffect(() => {
    if (notice === null) return
    if (notice.kind !== 'finished' && notice.kind !== 'error') return
    const timer = window.setTimeout(() => { store.clearNotice(noticeAt) }, NOTICE_MS)
    return () => { window.clearTimeout(timer) }
  }, [notice, noticeAt])

  const running = state.runs.filter(run => run.status === 'running')
  const commandKey = usesCommandKey()
  // Only these two notice kinds are rendered here; anything else must not keep
  // an otherwise empty shell alive.
  const shownNotice = notice !== null && (notice.kind === 'finished' || notice.kind === 'error') ? notice : null
  const noticeText = shownNotice === null
    ? ''
    : shownNotice.kind === 'finished'
      ? finishedText(shownNotice, t)
      : t(`error.${shownNotice.code}`) === `error.${shownNotice.code}`
        ? t('error.title')
        : t(`error.${shownNotice.code}`)

  if (running.length === 0 && shownNotice === null) return null

  const style = cardStyle(state.anchor)
  const count = running.length

  // Minimised: only the glyph and the count, so the pill cannot cover the app.
  if (state.minimized) {
    return React.createElement('button', {
      type: 'button',
      className: 'drs-pill',
      style,
      title: t('status.runningCount', { count }),
      'aria-label': t('status.runningCount', { count }),
      onClick: () => store.restoreCard(),
    },
    React.createElement(RunScriptsIcon, { size: 14 }),
    count > 0
      ? React.createElement('span', { className: 'drs-pill-count' }, String(count))
      : React.createElement('span', { className: 'drs-pill-alert', 'aria-hidden': true }),
    )
  }

  return React.createElement('section', {
    className: 'drs-card',
    style,
    role: 'region',
    'aria-label': t('title'),
  },
  React.createElement('div', { className: 'drs-card-head' },
    React.createElement('span', { className: 'drs-card-title' },
      count > 0
        ? t('status.runningCount', { count })
        : t('title')),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      title: t('action.minimize'),
      'aria-label': t('action.minimize'),
      onClick: () => store.toggleMinimized(),
    }, React.createElement(MinimizeGlyph)),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      title: count > 0 ? `${t('action.closeAll')} (${String(count)})` : t('action.close'),
      'aria-label': count > 0 ? `${t('action.closeAll')} (${String(count)})` : t('action.close'),
      onClick: () => {
        // Nothing is executing: closing only means taking the card away.
        if (count === 0) store.clearNotice(noticeAt)
        else void store.closeAll()
      },
    }, React.createElement(CloseGlyph)),
  ),
  noticeText === ''
    ? null
    : React.createElement('div', {
      className: 'drs-card-notice',
      'data-tone': shownNotice?.kind === 'error' ? 'error' : 'info',
      'aria-live': 'polite',
    }, noticeText),
  count === 0
    ? null
    : React.createElement('div', {
      className: 'drs-card-rows',
      role: 'list',
      'aria-live': 'polite',
    }, running.map(run => renderRow(run, t, commandKey))),
  )
}

/** Localize one finished line, including the failing output line when present. */
function finishedText(
  notice: {
    readonly script: string
    readonly status: RunSummary['status']
    readonly exitCode: number | null
    readonly lastLine: string | null
  },
  t: Translate,
): string {
  const statusLabel = t(`status.${notice.status}`)
  if (notice.status === 'failed') {
    const code = notice.exitCode === null ? '' : ` (${t('failure.exit', { code: notice.exitCode })})`
    const detail = notice.lastLine === null ? '' : ` — ${clip(notice.lastLine)}`
    return `${t('failure.script', { script: notice.script })}${code}${detail}`
  }
  return t('status.lastResult', { script: notice.script, status: statusLabel })
}

/** Keep a failure line inside the card without hiding the tail. */
function clip(line: string): string {
  const trimmed = line.trim()
  return trimmed.length > 90 ? `${trimmed.slice(0, 87)}…` : trimmed
}