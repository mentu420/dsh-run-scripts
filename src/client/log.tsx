/**
 * The run log view.
 *
 * A failure is read after the fact, and the card's one-line notice cannot show
 * it: this overlay renders the retained output tail of one run, keeps following
 * it while the script still executes, and offers the two actions a reader wants
 * next — copy the output, or run the script again.
 *
 * It is its own `shell.overlay` seat because its two entry points live in
 * different surfaces: the card (a frame overlay) and the panel's failure banner
 * (the sidebar page or the modal).
 */
import * as React from 'react'
import type { RunLog } from '../protocol.ts'
import { ApiError, fetchLog } from './api.ts'
import { useModalShell } from './dialog.tsx'
import { CloseGlyph, CopyGlyph, RestartGlyph } from './icons.tsx'
import { store } from './store.ts'
import type { PanelProps, Translate } from './types.ts'

/** How often the view re-reads a run that is still executing. */
const POLL_MS = 1000

/** How close to the bottom counts as "following the tail". */
const FOLLOW_SLACK_PX = 48

/** Above the panel modal, so a failure can be read over it. */
const Z_INDEX = 60

/** How long the copy confirmation (or its failure) stays on the button. */
const COPY_FEEDBACK_MS = 2000

/** Translate one route failure the same way the panel's notices do. */
function errorText(code: string, t: Translate): string {
  const key = `error.${code}`
  const translated = t(key)
  return translated === key ? t('error.title') : translated
}

/** Render the overlay, or nothing while no run is selected. */
export function RunScriptsLogOverlay(props: PanelProps): React.ReactElement | null {
  const t: Translate = props.t ?? ((key: string) => key)
  const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot)
  const runId = state.logOpen
  const surfaceRef = React.useRef<HTMLDivElement | null>(null)
  const bodyRef = React.useRef<HTMLPreElement | null>(null)
  /** Whether the view should keep the newest line in sight. */
  const follow = React.useRef(true)
  /** The tail together with the run it belongs to, so a switch cannot show a stale one. */
  const [entry, setEntry] = React.useState<{ readonly runId: string; readonly log: RunLog } | null>(null)
  /** Route error code, when the tail could not be read at all. */
  const [problem, setProblem] = React.useState<string | null>(null)
  const [copyState, setCopyState] = React.useState<'idle' | 'copied' | 'failed'>('idle')

  useModalShell(surfaceRef, runId !== null, () => { store.closeLog() })

  // Read once, then follow the run until it reaches a terminal state.
  React.useEffect(() => {
    if (runId === null) {
      setEntry(null)
      setProblem(null)
      setCopyState('idle')
      follow.current = true
      return
    }
    // A different run starts empty: the tail below is only shown when its own
    // run id still matches, so nothing of the previous run leaks through.
    setProblem(null)
    setCopyState('idle')
    follow.current = true
    let cancelled = false
    let timer: number | null = null
    const tick = async (): Promise<void> => {
      try {
        const next = await fetchLog(runId)
        if (cancelled) return
        setEntry({ runId, log: next })
        setProblem(null)
        // A terminal run cannot print again, so this was the last read.
        if (next.status !== 'running') return
      } catch (error) {
        if (cancelled) return
        // A missed read is not the end of the run: keep following it.
        setProblem(error instanceof ApiError ? error.code : 'network')
      }
      timer = window.setTimeout(() => { void tick() }, POLL_MS)
    }
    void tick()
    return () => {
      cancelled = true
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [runId])

  // Only the tail that belongs to the run on screen is ever rendered, so a
  // switch to another run starts empty instead of showing the previous one.
  const log = entry !== null && entry.runId === runId ? entry.log : null
  const loaded = log !== null

  // Follow the tail, unless the reader scrolled back to read something.
  React.useEffect(() => {
    const body = bodyRef.current
    if (body === null || !follow.current) return
    body.scrollTop = body.scrollHeight
  }, [log])

  // Land the keyboard inside the modal: the tail first, the frame as fallback.
  React.useEffect(() => {
    if (runId === null) return
    const target = bodyRef.current ?? surfaceRef.current
    target?.focus()
  }, [runId, loaded])

  React.useEffect(() => {
    if (copyState === 'idle') return
    const timer = window.setTimeout(() => { setCopyState('idle') }, COPY_FEEDBACK_MS)
    return () => { window.clearTimeout(timer) }
  }, [copyState])

  if (runId === null) return null

  const lines = log?.lines ?? []
  const summary = state.runs.find(run => run.id === runId)
  const title = log === null
    ? t('log.title')
    : [log.packageRelPath === '' ? log.repoName : `${log.repoName} › ${log.packageRelPath}`, log.script]
      .join(' · ')

  const copyLabel = copyState === 'copied'
    ? t('action.copied')
    : copyState === 'failed' ? t('log.copyFailed') : t('action.copy')

  const body = lines.length === 0
    ? React.createElement('p', { className: 'drs-log-empty' },
      problem === null ? t('log.empty') : errorText(problem, t))
    : React.createElement('pre', {
        ref: bodyRef,
        className: 'drs-log-body',
        tabIndex: 0,
        'aria-label': t('log.body'),
        onScroll: (event: React.UIEvent<HTMLPreElement>) => {
          const element = event.currentTarget
          follow.current = element.scrollHeight - element.scrollTop - element.clientHeight <= FOLLOW_SLACK_PX
        },
      }, lines.map((line, index) => React.createElement('span', {
        key: `${String(index)}`,
        className: 'drs-log-line',
        'data-stream': line.stream,
      }, line.text, '\n')))

  return React.createElement('div', {
    className: 'drs-dialog-layer',
    style: { zIndex: Z_INDEX },
  },
  React.createElement('div', {
    className: 'drs-dialog-backdrop',
    onMouseDown: (event: React.MouseEvent) => {
      if (event.target === event.currentTarget) store.closeLog()
    },
  }),
  React.createElement('div', {
    ref: surfaceRef,
    className: 'drs-dialog drs-log-dialog',
    role: 'dialog',
    'aria-modal': true,
    'aria-label': title,
    tabIndex: -1,
  },
  React.createElement('div', { className: 'drs-dialog-head' },
    React.createElement('h2', { className: 'drs-dialog-title drs-log-title' }, title),
    React.createElement('div', { className: 'drs-log-actions' },
    log === null
      ? null
      : React.createElement('span', {
        className: 'drs-status-chip',
        'data-status': log.status,
      }, log.exitCode === null
        ? t(`status.${log.status}`)
        : `${t(`status.${log.status}`)} · ${t('failure.exit', { code: log.exitCode })}`),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      disabled: lines.length === 0,
      title: copyLabel,
      'aria-label': copyLabel,
      onClick: () => {
        const text = lines.map(line => line.text).join('\n')
        const write = navigator.clipboard?.writeText(text)
        if (write === undefined) {
          setCopyState('failed')
          return
        }
        void write.then(
          () => { setCopyState('copied') },
          () => { setCopyState('failed') },
        )
      },
    }, React.createElement(CopyGlyph)),
    summary === undefined
      ? null
      : React.createElement('button', {
        type: 'button',
        className: 'drs-icon-btn',
        title: t('action.restart'),
        'aria-label': `${t('action.restart')} ${summary.script}`,
        onClick: () => {
          void store.restart(summary).then((next) => {
            if (next !== null) store.openLog(next)
          })
        },
      }, React.createElement(RestartGlyph)),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      title: t('dialog.close'),
      'aria-label': t('dialog.close'),
      onClick: () => store.closeLog(),
    }, React.createElement(CloseGlyph)),
    ),
  ),
  problem !== null && lines.length > 0
    ? React.createElement('p', { className: 'drs-log-note drs-log-note-error', role: 'status' },
      errorText(problem, t))
    : null,
  log !== null && log.truncated
    ? React.createElement('p', { className: 'drs-log-note' }, t('log.truncated', { count: lines.length }))
    : null,
  log === null
    ? null
    : React.createElement('p', { className: 'drs-log-command' }, log.command),
  body,
  ),
  )
}
