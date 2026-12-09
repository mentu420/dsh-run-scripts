/**
 * The modal surface: its open/closed state and the state it shares with the page.
 *
 * The panel renders behind two surfaces, so these tests pin the two rules that
 * keep them coherent: the dialog flag is a single source of truth, and the
 * shared document notifies both surfaces exactly once per change.
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { DEFAULT_SHORTCUTS } from '../src/config.ts'
import { parseChord } from '../src/chord.ts'
import { store } from '../src/client/store.ts'
import {
  panelUi, resetForWorkspace, setCollapsed, setQuery, setTarget, subscribePanelUi,
} from '../src/client/ui.ts'

describe('dialog state', () => {
  test('opens with the list focused', () => {
    store.closeDialog()
    const before = store.getSnapshot().focusRequest
    store.openDialog()
    const state = store.getSnapshot()
    assert.equal(state.dialogOpen, true)
    assert.equal(state.focusTarget, 'list')
    assert.ok(state.focusRequest > before, 'opening must ask the surface for focus')
  })

  test('toggles closed and open again', () => {
    store.closeDialog()
    store.toggleDialog()
    assert.equal(store.getSnapshot().dialogOpen, true)
    store.toggleDialog()
    assert.equal(store.getSnapshot().dialogOpen, false)
  })

  test('closing an already closed dialog keeps the snapshot', () => {
    store.closeDialog()
    const before = store.getSnapshot()
    store.closeDialog()
    assert.equal(store.getSnapshot(), before, 'a no-op close must not re-render subscribers')
  })
})

describe('shared panel state', () => {
  test('subscribers hear every field exactly once', () => {
    resetForWorkspace(null, false)
    let calls = 0
    const stop = subscribePanelUi(() => { calls += 1 })
    setQuery('build')
    setTarget({ repoRelPath: 'a', packageRelPath: '' })
    setCollapsed(true)
    stop()
    assert.equal(calls, 3)
    assert.deepEqual(panelUi(), {
      query: 'build',
      target: { repoRelPath: 'a', packageRelPath: '' },
      collapsed: true,
    })
  })

  test('an unchanged value notifies nobody', () => {
    resetForWorkspace(null, false)
    setQuery('lint')
    let calls = 0
    const stop = subscribePanelUi(() => { calls += 1 })
    setQuery('lint')
    setCollapsed(false)
    stop()
    assert.equal(calls, 0)
  })

  test('a workspace switch clears the query but keeps what was resolved', () => {
    setQuery('deploy')
    setCollapsed(false)
    resetForWorkspace({ repoRelPath: 'b', packageRelPath: 'packages/x' }, true)
    assert.deepEqual(panelUi(), {
      query: '',
      target: { repoRelPath: 'b', packageRelPath: 'packages/x' },
      collapsed: true,
    })
  })
})

describe('default chords', () => {
  test('the workspace picker answers to primary+shift+E', () => {
    assert.equal(DEFAULT_SHORTCUTS.workspace, 'primary+shift+KeyE')
    assert.deepEqual(parseChord(DEFAULT_SHORTCUTS.workspace), {
      code: 'KeyE',
      modifiers: ['primary', 'shift'],
    })
  })

  test('every default parses and no two commands share one', () => {
    const seen = new Set<string>()
    for (const chord of Object.values(DEFAULT_SHORTCUTS)) {
      assert.notEqual(parseChord(chord), null, `"${chord}" must parse`)
      assert.equal(seen.has(chord), false, `"${chord}" is bound twice`)
      seen.add(chord)
    }
  })
})
