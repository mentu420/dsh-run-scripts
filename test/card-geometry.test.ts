/** Drag clamping and magnetic side snapping for the floating run card. */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  CARD_EDGE_GAP, clampCardPoint, positionToPoint, snapCardPoint,
} from '../src/client/card-geometry.ts'

const viewport = { width: 1000, height: 800 }
const box = { width: 253, height: 200 }

describe('card geometry', () => {
  test('clamps a dragged point inside the viewport with the edge gap', () => {
    assert.deepEqual(clampCardPoint(-50, -20, box, viewport), { left: CARD_EDGE_GAP, top: CARD_EDGE_GAP })
    assert.deepEqual(clampCardPoint(900, 700, box, viewport), {
      left: viewport.width - box.width - CARD_EDGE_GAP,
      top: viewport.height - box.height - CARD_EDGE_GAP,
    })
    // A point already inside is untouched.
    assert.deepEqual(clampCardPoint(300, 250, box, viewport), { left: 300, top: 250 })
  })

  test('snaps to the nearest horizontal edge on release', () => {
    assert.deepEqual(snapCardPoint(80, 140, box, viewport), { side: 'left', y: 140 })
    assert.deepEqual(snapCardPoint(700, 140, box, viewport), { side: 'right', y: 140 })
  })

  test('snapping clamps the height and uses the card centre, not its left edge', () => {
    // Left edge is left of the midline, but the centre sits on the right half.
    assert.deepEqual(snapCardPoint(380, 999, box, viewport), { side: 'right', y: 588 })
  })

  test('resolves a persisted side to the matching edge and re-clamps after resize', () => {
    assert.deepEqual(positionToPoint({ side: 'left', y: 140 }, box, viewport), { left: 12, top: 140 })
    assert.deepEqual(positionToPoint({ side: 'right', y: 140 }, box, viewport), { left: 735, top: 140 })
    assert.deepEqual(positionToPoint({ side: 'right', y: 999 }, box, { width: 500, height: 400 }), {
      left: 500 - box.width - 12,
      top: 400 - box.height - 12,
    })
  })

  test('keeps the card usable when the viewport is narrower than the card', () => {
    assert.deepEqual(positionToPoint({ side: 'right', y: 40 }, box, { width: 200, height: 400 }), {
      left: 12,
      top: 40,
    })
  })
})