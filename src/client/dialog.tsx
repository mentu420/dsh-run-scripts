/** A small modal dialog: portal, Escape, focus containment, focus hand-back. */
import * as React from 'react'
import { CloseGlyph } from './icons.tsx'
import type { Translate } from './types.ts'

/** Props of one dialog. */
interface DialogProps {
  readonly title: string
  readonly t: Translate
  readonly onClose: () => void
  readonly children: React.ReactNode
  /** Element focus returns to when the dialog closes. */
  readonly returnFocusTo?: HTMLElement | null
}

/** Elements that take part in the Tab cycle. */
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Render one modal dialog over the whole viewport.
 *
 * The card lives in the frame overlay and the panel in the main column; a dialog
 * has to escape both, so it portals to `document.body` and positions itself
 * fixed. Escape and a backdrop press close it, Tab stays inside, and focus goes
 * back to the control that opened it.
 */
export function Dialog({ title, t, onClose, children, returnFocusTo }: DialogProps): React.ReactElement {
  const panelRef = React.useRef<HTMLDivElement | null>(null)
  const titleId = React.useId()

  React.useEffect(() => {
    const previous = returnFocusTo ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    const body = document.body
    const overflow = body.style.overflow
    body.style.overflow = 'hidden'
    const first = panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()
    return () => {
      body.style.overflow = overflow
      previous?.focus()
    }
  }, [returnFocusTo])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (panel === null) return
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)]
        .filter(element => element.offsetParent !== null || element === document.activeElement)
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (first === undefined || last === undefined) return
      const active = document.activeElement
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault()
        last.focus()
        return
      }
      if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => { document.removeEventListener('keydown', onKeyDown, true) }
  }, [onClose])

  return React.createElement('div', {
    className: 'drs-backdrop',
    onMouseDown: (event: React.MouseEvent) => {
      if (event.target === event.currentTarget) onClose()
    },
  },
  React.createElement('div', {
    ref: panelRef,
    className: 'drs-dialog',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': titleId,
  },
  React.createElement('div', { className: 'drs-dialog-head' },
    React.createElement('h2', { id: titleId, className: 'drs-dialog-title' }, title),
    React.createElement('button', {
      type: 'button',
      className: 'drs-icon-btn',
      title: t('dialog.close'),
      'aria-label': t('dialog.close'),
      onClick: onClose,
    }, React.createElement(CloseGlyph)),
  ),
  React.createElement('div', { className: 'drs-dialog-body' }, children),
  ),
  )
}