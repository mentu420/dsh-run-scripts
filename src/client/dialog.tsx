/**
 * The modal shell the shortcut opens.
 *
 * It carries only the frame — backdrop, size, focus trap, Escape, and handing
 * focus back to whatever had it — and renders the panel inside. That keeps one
 * panel implementation behind two surfaces instead of two panels that drift.
 */
import * as React from 'react'
import { store, type StoreState } from './store.ts'
import { RunScriptsPanel } from './panel.tsx'
import { CloseGlyph } from './icons.tsx'
import type { PanelProps, Translate } from './types.ts'

/** How far above the run card and the pickers the modal sits. */
const Z_INDEX = 50

/** Elements that can hold focus inside the modal. */
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** Props the overlay seat passes in. */
export interface DialogProps extends PanelProps {
  readonly t?: Translate
}

/**
 * Render the modal, or nothing while it is closed.
 *
 * The panel is unmounted while closed rather than hidden: a closed modal must
 * not keep a second copy of the store's polling and focus bookkeeping alive.
 * @param props - panel props forwarded to the shared panel.
 * @returns the modal, or `null`.
 */
export function RunScriptsDialog(props: DialogProps): React.ReactElement | null {
  const t: Translate = props.t ?? ((key: string) => key)
  const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot)
  const open = state.dialogOpen
  const surfaceRef = React.useRef<HTMLDivElement | null>(null)
  /** The element that had focus when the modal opened. */
  const restoreRef = React.useRef<HTMLElement | null>(null)
  /** Open state from the previous render, so the effects know the transition. */
  const wasOpen = React.useRef(false)

  // Remember what had focus, and give it back when the modal closes.
  React.useEffect(() => {
    if (open && !wasOpen.current) {
      restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
    if (!open && wasOpen.current) {
      const previous = restoreRef.current
      restoreRef.current = null
      previous?.focus()
    }
    wasOpen.current = open
  }, [open])

  // Lock the page behind the modal for as long as it is open.
  React.useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [open])

  // Escape closes, and Tab stays inside the modal.
  React.useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        store.closeDialog()
        return
      }
      if (event.key !== 'Tab') return
      const surface = surfaceRef.current
      if (surface === null) return
      const focusable = [...surface.querySelectorAll<HTMLElement>(FOCUSABLE)]
        .filter(element => element.offsetParent !== null)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (first === undefined || last === undefined) {
        event.preventDefault()
        return
      }
      const active = document.activeElement
      if (event.shiftKey && (active === first || !surface.contains(active))) {
        event.preventDefault()
        last.focus()
        return
      }
      if (!event.shiftKey && (active === last || !surface.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => { document.removeEventListener('keydown', onKeyDown, true) }
  }, [open])

  if (!open) return null

  return React.createElement('div', {
    className: 'drs-dialog-layer',
    style: { zIndex: Z_INDEX },
  },
  React.createElement('div', {
    className: 'drs-dialog-backdrop',
    onMouseDown: (event: React.MouseEvent) => {
      if (event.target === event.currentTarget) store.closeDialog()
    },
  }),
  React.createElement('div', {
    ref: surfaceRef,
    className: 'drs-dialog',
    role: 'dialog',
    'aria-modal': true,
    'aria-label': t('title'),
  },
  React.createElement('div', { className: 'drs-dialog-head' },
    React.createElement('h2', { className: 'drs-dialog-title' }, t('title')),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      title: t('dialog.close'),
      'aria-label': t('dialog.close'),
      onClick: () => store.closeDialog(),
    }, React.createElement(CloseGlyph)),
  ),
  React.createElement('div', { className: 'drs-dialog-body' },
    React.createElement(RunScriptsPanel, { ...props, surface: 'dialog' }),
  ),
  ),
  )
}

/** Re-export so callers can type the store state they receive. */
export type { StoreState }
