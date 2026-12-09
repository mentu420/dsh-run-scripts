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

/** How many modals currently hold the page scroll lock. */
let pageLocks = 0

/** The overflow the first lock found; the last release puts it back. */
let pageOverflow = ''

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
 * Give one modal its shared behaviour: locked page, Escape, and a focus trap.
 *
 * The run log is a second modal in this bundle, so the behaviour lives here
 * rather than being copied into it; both surfaces then close and trap alike.
 * @param surfaceRef - the modal element that holds the focus trap.
 * @param open - whether the modal is on screen.
 * @param onClose - called for Escape and for the focus hand-back.
 * @param isTopmost - answer whether this modal is the one Escape belongs to;
 *   the run log can sit above the panel modal, and one Escape must close one.
 */
export function useModalShell(
  surfaceRef: React.RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
  isTopmost: () => boolean = () => true,
): void {
  const restoreRef = React.useRef<HTMLElement | null>(null)
  const wasOpen = React.useRef(false)
  // Callers pass a fresh arrow on every render, so the effect must not depend on
  // the identity; the ref keeps the latest one without re-subscribing.
  const closeRef = React.useRef(onClose)
  closeRef.current = onClose
  const topmostRef = React.useRef(isTopmost)
  topmostRef.current = isTopmost

  // Remember what had focus, and give it back when the modal closes.
  React.useEffect(() => {
    if (open && !wasOpen.current) {
      restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
    if (!open && wasOpen.current) {
      const previous = restoreRef.current
      restoreRef.current = null
      // A modal opened on top may have unmounted the element that had focus.
      if (previous !== null && previous.isConnected) previous.focus()
    }
    wasOpen.current = open
  }, [open])

  // Lock the page behind the modal for as long as it is open.
  //
  // Two modals can be up at once, and they do not close in open order, so the
  // lock is counted: only the last release restores what the first lock found.
  React.useEffect(() => {
    if (!open) return
    if (pageLocks === 0) pageOverflow = document.body.style.overflow
    pageLocks += 1
    document.body.style.overflow = 'hidden'
    return () => {
      pageLocks -= 1
      if (pageLocks === 0) document.body.style.overflow = pageOverflow
    }
  }, [open])

  // Escape closes, and Tab stays inside the modal.
  React.useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!topmostRef.current()) return
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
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
  }, [open, surfaceRef])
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
  useModalShell(
    surfaceRef,
    open,
    () => { store.closeDialog() },
    // The log overlay sits above this modal; Escape belongs to it while it is up.
    () => store.getSnapshot().logOpen === null,
  )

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
    // The log overlay can sit on top of this modal; only the top one is modal.
    'aria-modal': state.logOpen === null,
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
