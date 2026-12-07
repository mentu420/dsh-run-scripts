/**
 * A zero-size anchor rendered in the conversation header's corner seat.
 *
 * The run card has to sit at the conversation's top-right without measuring
 * another plugin's DOM. This seat already lives at exactly that edge and moves
 * with the right column, so the card only needs the rect of this element — which
 * the plugin itself renders.
 */
import * as React from 'react'
import { store } from './store.ts'

/** How long the anchor tolerates an unobserved layout change before re-measuring. */
const POLL_MS = 500

/** The anchor element; renders nothing visible. */
export function HeaderAnchor(): React.ReactElement {
  const ref = React.useRef<HTMLSpanElement | null>(null)

  React.useEffect(() => {
    const element = ref.current
    if (element === null) return
    let timer: number | null = null

    const measure = (): void => {
      const rect = element.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0 && rect.top === 0) return
      store.setAnchor({ top: rect.top, bottom: rect.bottom, right: rect.right })
    }

    measure()
    // The seat resizes with the header, the window resizes the frame, and the
    // right column opening or closing moves this element without either event.
    // A slow poll while the card is visible covers that third case.
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener('resize', measure)

    const sync = (): void => {
      const needsPolling = store.getSnapshot().runs.some(run => run.status === 'running')
      if (needsPolling && timer === null) timer = window.setInterval(measure, POLL_MS)
      if (!needsPolling && timer !== null) {
        window.clearInterval(timer)
        timer = null
      }
    }
    sync()
    const unsubscribe = store.subscribe(sync)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      unsubscribe()
      if (timer !== null) window.clearInterval(timer)
      store.setAnchor(null)
    }
  }, [])

  return React.createElement('span', {
    ref,
    className: 'drs-anchor',
    'data-drs-anchor': '',
    'aria-hidden': true,
  })
}