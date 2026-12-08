/**
 * Chord parsing shared by both halves.
 *
 * The plugin stores shortcuts as one string in its configuration
 * (`primary+shift+KeyK`), because a configuration field has to be a scalar. The
 * Host validates that string before it is written, and the browser half turns it
 * into the `{ code, modifiers }` shape the shortcuts service registers. Both
 * sides use this module so a chord that validates is a chord that registers.
 */

/** One modifier a chord may declare. `primary` is resolved per platform. */
export type ChordModifier = 'primary' | 'control' | 'alt' | 'shift' | 'meta'

/** A parsed chord, ready for `shortcuts.register()`. */
export interface ChordBinding {
  readonly code: string
  readonly modifiers: readonly ChordModifier[]
}

/** Every modifier name, longest first so `primary` is not read as a prefix of nothing. */
const MODIFIERS: readonly ChordModifier[] = ['primary', 'control', 'alt', 'shift', 'meta']

/**
 * Physical key codes a chord may use.
 *
 * Kept to the keys a configuration author can reasonably type: letters, digits,
 * function keys, and the punctuation codes the shortcuts service names. Anything
 * else is refused instead of being forwarded to a service that would throw.
 */
const CODES: ReadonlySet<string> = new Set([
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(letter => `Key${letter}`),
  ...Array.from({ length: 10 }, (_, index) => `Digit${String(index)}`),
  ...Array.from({ length: 12 }, (_, index) => `F${String(index + 1)}`),
  'Slash', 'Backslash', 'Comma', 'Period', 'Semicolon', 'Quote', 'BracketLeft',
  'BracketRight', 'Minus', 'Equal', 'Backquote', 'Enter', 'Escape', 'Space',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Home', 'End', 'PageUp', 'PageDown', 'Tab',
])

/** The most modifiers one chord may carry. */
const MAX_MODIFIERS = 3

/**
 * Parse one configured chord.
 *
 * Accepted form: one to three modifiers, then exactly one key code, joined with
 * `+` and matched case-insensitively (`PRIMARY+SHIFT+KeyK` is the same chord).
 * @param text - the configured string.
 * @returns the binding, or `null` when the string is not a usable chord.
 */
export function parseChord(text: string): ChordBinding | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const parts = trimmed.split('+').map(part => part.trim())
  if (parts.length < 2) return null
  const codeText = parts[parts.length - 1]
  if (codeText === undefined) return null
  const code = canonicalCode(codeText)
  if (code === null) return null
  const modifiers: ChordModifier[] = []
  for (const part of parts.slice(0, -1)) {
    const modifier = canonicalModifier(part)
    if (modifier === null) return null
    if (modifiers.includes(modifier)) return null
    modifiers.push(modifier)
  }
  if (modifiers.length === 0 || modifiers.length > MAX_MODIFIERS) return null
  // `primary` already expands to the platform's own key; pairing it with the
  // explicit equivalent would register two different chords for one string.
  const conflict = modifiers.includes('primary')
    && (modifiers.includes('control') || modifiers.includes('meta'))
  if (conflict) return null
  return { code, modifiers }
}

/** Normalize one key-code token, or answer `null` when it is not allowed. */
function canonicalCode(text: string): string | null {
  if (CODES.has(text)) return text
  const lower = text.toLowerCase()
  for (const candidate of CODES) {
    if (candidate.toLowerCase() === lower) return candidate
  }
  return null
}

/** Normalize one modifier token, or answer `null`. */
function canonicalModifier(text: string): ChordModifier | null {
  const lower = text.toLowerCase()
  for (const modifier of MODIFIERS) if (modifier === lower) return modifier
  return null
}

/**
 * Render a binding back to its configured string.
 * @param binding - a parsed chord.
 * @returns the canonical `modifier+…+Code` text.
 */
export function formatChord(binding: ChordBinding): string {
  return [...binding.modifiers, binding.code].join('+')
}

/** The profiles a configured chord is declared for, in registration order. */
export const CHORD_PROFILES = [
  'desktop:macos',
  'desktop:windows',
  'desktop:linux',
  'web:macos',
  'web:windows',
] as const

/**
 * Build the `defaults` object `shortcuts.register()` expects.
 *
 * `web:linux` is deliberately absent: the Web allowlist for Linux admits only a
 * fixed handful of combinations, and declaring an inadmissible default makes
 * `register()` throw for every profile. A Linux browser user rebinds the command
 * in Settings → Shortcuts instead.
 * @param binding - the configured chord.
 * @returns one default per supported profile.
 */
export function chordDefaults(
  binding: ChordBinding,
): Record<(typeof CHORD_PROFILES)[number], { readonly code: string; readonly modifiers: readonly ChordModifier[] }> {
  const entry = { code: binding.code, modifiers: binding.modifiers }
  return {
    'desktop:macos': entry,
    'desktop:windows': entry,
    'desktop:linux': entry,
    'web:macos': entry,
    'web:windows': entry,
  }
}

/**
 * Render a chord as the keycaps a user sees.
 * @param binding - a parsed chord.
 * @param platform - the running platform, which picks the symbol set.
 * @returns the keycaps, e.g. `['⌘', '⇧', 'K']`.
 */
export function chordKeycaps(binding: ChordBinding, platform: 'macos' | 'windows' | 'linux'): readonly string[] {
  const symbols = platform === 'macos'
    ? { primary: '⌘', control: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' }
    : { primary: 'Ctrl', control: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Meta' }
  const key = binding.code.startsWith('Key')
    ? binding.code.slice(3)
    : binding.code.startsWith('Digit') ? binding.code.slice(5) : binding.code
  return [...binding.modifiers.map(modifier => symbols[modifier]), key]
}