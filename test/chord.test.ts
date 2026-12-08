/** Chord parsing, rendering and the configuration rules around it. */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { chordDefaults, chordKeycaps, formatChord, parseChord } from '../src/chord.ts'
import { validateConfigPatch } from '../src/config.ts'

describe('parseChord', () => {
  test('parses one modifier plus a letter', () => {
    assert.deepEqual(parseChord('primary+shift+KeyK'), {
      code: 'KeyK',
      modifiers: ['primary', 'shift'],
    })
  })

  test('is case-insensitive and tolerant of spaces', () => {
    assert.deepEqual(parseChord('PRIMARY + Shift + keyk'), {
      code: 'KeyK',
      modifiers: ['primary', 'shift'],
    })
  })

  test('accepts digits, function keys and punctuation', () => {
    assert.equal(parseChord('primary+Digit3')?.code, 'Digit3')
    assert.equal(parseChord('alt+F5')?.code, 'F5')
    assert.equal(parseChord('primary+Slash')?.code, 'Slash')
  })

  test('refuses a chord without a modifier', () => {
    assert.equal(parseChord('KeyK'), null)
  })

  test('refuses an unknown key code', () => {
    assert.equal(parseChord('primary+Nope'), null)
    assert.equal(parseChord('primary+KeyKK'), null)
  })

  test('refuses a repeated or unknown modifier', () => {
    assert.equal(parseChord('primary+primary+KeyK'), null)
    assert.equal(parseChord('hyper+KeyK'), null)
  })

  test('refuses primary together with control or meta', () => {
    assert.equal(parseChord('primary+control+KeyK'), null)
    assert.equal(parseChord('primary+meta+KeyK'), null)
  })

  test('refuses an empty string and a bare separator', () => {
    assert.equal(parseChord(''), null)
    assert.equal(parseChord('   '), null)
    assert.equal(parseChord('+'), null)
  })

  test('round-trips through formatChord', () => {
    const binding = parseChord('shift+primary+KeyF')
    assert.ok(binding !== null)
    const text = formatChord(binding)
    assert.deepEqual(parseChord(text), binding)
  })
})

describe('chordDefaults', () => {
  test('declares every supported profile and never web:linux', () => {
    const binding = parseChord('primary+shift+KeyK')
    assert.ok(binding !== null)
    const defaults = chordDefaults(binding)
    assert.deepEqual(Object.keys(defaults).sort(), [
      'desktop:linux',
      'desktop:macos',
      'desktop:windows',
      'web:macos',
      'web:windows',
    ])
  })
})

describe('chordKeycaps', () => {
  test('macOS uses symbols, other platforms spell the modifiers', () => {
    const binding = parseChord('primary+shift+KeyK')
    assert.ok(binding !== null)
    assert.deepEqual(chordKeycaps(binding, 'macos'), ['⌘', '⇧', 'K'])
    assert.deepEqual(chordKeycaps(binding, 'windows'), ['Ctrl', 'Shift', 'K'])
    assert.deepEqual(chordKeycaps(binding, 'linux'), ['Ctrl', 'Shift', 'K'])
  })
})

describe('shortcut configuration', () => {
  test('accepts four distinct chords', () => {
    const result = validateConfigPatch({
      shortcutPanel: 'primary+shift+KeyR',
      shortcutWorkspace: 'primary+shift+KeyW',
      shortcutRepo: 'primary+shift+KeyK',
      shortcutSearch: 'primary+shift+KeyF',
    })
    assert.equal(result.ok, true)
  })

  test('normalizes the stored form', () => {
    const result = validateConfigPatch({ shortcutRepo: 'PRIMARY + Shift + keyk' })
    assert.equal(result.ok, true)
    if (result.ok) assert.equal(result.value.shortcutRepo, 'primary+shift+KeyK')
  })

  test('refuses an unusable chord', () => {
    const result = validateConfigPatch({ shortcutRepo: 'KeyK' })
    assert.equal(result.ok, false)
    if (!result.ok) assert.match(result.message, /not a usable chord/u)
  })

  test('refuses two commands sharing one chord', () => {
    const result = validateConfigPatch({
      shortcutRepo: 'primary+shift+KeyK',
      shortcutSearch: 'primary+shift+KeyK',
    })
    assert.equal(result.ok, false)
    if (!result.ok) assert.match(result.message, /cannot share/u)
  })

  test('refuses an unknown key', () => {
    const result = validateConfigPatch({ shortcutNope: 'primary+shift+KeyK' })
    assert.equal(result.ok, false)
  })
})
