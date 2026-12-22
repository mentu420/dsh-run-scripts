/**
 * Geometry for the draggable run card: free dragging clamped to the viewport,
 * and magnetic snapping to the nearest horizontal edge on release.
 */

/** One horizontal edge the card snaps to. */
export type CardSide = 'left' | 'right'

/** Persisted resting position: a snapped edge plus the vertical offset. */
export interface CardPosition {
  readonly side: CardSide
  readonly y: number
}

/** Measured size of the card or minimised pill. */
export interface CardSize {
  readonly width: number
  readonly height: number
}

/** Current viewport size. */
export interface ViewportSize {
  readonly width: number
  readonly height: number
}

/** Top-left corner in viewport coordinates. */
export interface CardPoint {
  readonly left: number
  readonly top: number
}

/** Clearance kept between the card and every viewport edge. */
export const CARD_EDGE_GAP = 12

/** Pointer travel before a press becomes a drag, so a tap still restores the pill. */
export const DRAG_THRESHOLD = 4

/** Keep one axis value inside `[min, max]`, tolerating an inverted empty range. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** Clamp a dragged top-left corner so the whole box stays inside the viewport. */
export function clampCardPoint(
  left: number,
  top: number,
  box: CardSize,
  viewport: ViewportSize,
  gap: number = CARD_EDGE_GAP,
): CardPoint {
  const maxLeft = Math.max(gap, viewport.width - box.width - gap)
  const maxTop = Math.max(gap, viewport.height - box.height - gap)
  return {
    left: clamp(left, gap, maxLeft),
    top: clamp(top, gap, maxTop),
  }
}

/** Resolve a persisted side + height into a viewport point, clamped after resize. */
export function positionToPoint(
  position: CardPosition,
  box: CardSize,
  viewport: ViewportSize,
  gap: number = CARD_EDGE_GAP,
): CardPoint {
  const left = position.side === 'left' ? gap : viewport.width - box.width - gap
  return clampCardPoint(left, position.y, box, viewport, gap)
}

/** Snap a released drag to the closer horizontal edge, keeping its clamped height. */
export function snapCardPoint(
  left: number,
  top: number,
  box: CardSize,
  viewport: ViewportSize,
  gap: number = CARD_EDGE_GAP,
): CardPosition {
  const point = clampCardPoint(left, top, box, viewport, gap)
  const side: CardSide = point.left + box.width / 2 <= viewport.width / 2 ? 'left' : 'right'
  return { side, y: Math.round(point.top) }
}