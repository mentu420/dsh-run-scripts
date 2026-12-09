/**
 * The four commands the panel contributes, and their live keycaps.
 *
 * The Host owns the configured chords; this module registers them and swaps the
 * registration when the configuration changes. Defaults are registered
 * synchronously so the shortcuts work before the first `/state` answer arrives,
 * and a refused registration falls back to the built-in defaults instead of
 * leaving every command dead.
 */
import { DEFAULT_SHORTCUTS } from '../config.ts'
import { chordDefaults, chordKeycaps, formatChord, parseChord, type ChordBinding } from '../chord.ts'
import type { ShortcutConfig } from '../protocol.ts'
import type { ShortcutsServiceLike } from './types.ts'

/** Identity of each command the plugin owns. */
export const COMMAND_IDS = {
  panel: 'run-scripts.open',
  workspace: 'run-scripts.focus-workspace',
  repo: 'run-scripts.focus-repo',
  search: 'run-scripts.focus-search',
} as const

/** Which command a key focuses. */
export type CommandKey = keyof typeof COMMAND_IDS

/** The action one command performs when it fires. */
export type CommandAction = 'open' | 'workspace' | 'repo' | 'search'

/** The chords currently registered, rendered as keycaps. */
const keycaps = new Map<CommandKey, readonly string[]>()

const listeners = new Set<() => void>()

/** Every registered keycap set, keyed by command. */
export function currentKeycaps(): ReadonlyMap<CommandKey, readonly string[]> {
  return keycaps
}

/** Subscribe to keycap changes. */
export function subscribeKeycaps(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Publish one command's keycaps. */
function setKeycaps(key: CommandKey, next: readonly string[]): void {
  const previous = keycaps.get(key)
  if (previous !== undefined
    && previous.length === next.length
    && previous.every((cap, index) => cap === next[index])) return
  keycaps.set(key, next)
  for (const listener of [...listeners]) listener()
}

/** The configured chords, parsed, with built-in defaults for anything unusable. */
export function resolveChords(config: ShortcutConfig | null): Record<CommandKey, ChordBinding> {
  const source = config ?? DEFAULT_SHORTCUTS
  const read = (text: string, fallback: string): ChordBinding => parseChord(text)
    ?? parseChord(fallback)
    ?? { code: 'KeyR', modifiers: ['primary', 'shift'] }
  return {
    panel: read(source.panel, DEFAULT_SHORTCUTS.panel),
    workspace: read(source.workspace, DEFAULT_SHORTCUTS.workspace),
    repo: read(source.repo, DEFAULT_SHORTCUTS.repo),
    search: read(source.search, DEFAULT_SHORTCUTS.search),
  }
}

/** Everything one registration pass needs. */
export interface ShortcutHost {
  readonly shortcuts: ShortcutsServiceLike
  /** Label for one command, in the current language. */
  readonly label: (key: CommandKey) => string
  /** Whether one of this plugin's surfaces is on screen. */
  readonly isSurfaceActive: () => boolean
  /** Run one command's action. */
  readonly run: (action: CommandAction) => void
  /** Report a registration failure, or `null` when it worked. */
  readonly reportError: (message: string | null) => void
}

/**
 * Register the four commands and return one disposer.
 *
 * A failing chord is retried with the built-in default so one bad configuration
 * value cannot disable the other three; the failure is still reported.
 * @param host - services and callbacks the commands need.
 * @param config - the configured chords, or `null` before `/state` arrives.
 * @returns a disposer removing every registration.
 */
export function registerCommands(host: ShortcutHost, config: ShortcutConfig | null): () => void {
  const chords = resolveChords(config)
  const disposers: (() => void)[] = []
  const failures: string[] = []

  const register = (key: CommandKey, binding: ChordBinding): boolean => {
    const action = ACTION_OF[key]
    try {
      disposers.push(host.shortcuts.register({
        id: COMMAND_IDS[key],
        label: () => host.label(key),
        aliases: ALIASES_OF[key],
        defaults: chordDefaults(binding),
        // Only opening the dialog works from anywhere; the three focus commands
        // belong to whichever surface is on screen and must not swallow keys
        // elsewhere.
        regions: key === 'panel' ? ['page', 'editable', 'terminal'] : ['page'],
        modals: [],
        resolve: () => {
          if (key !== 'panel' && !host.isSurfaceActive()) return { status: 'pass' }
          return {
            status: 'handled',
            run: () => { host.run(action) },
          }
        },
      }))
      setKeycaps(key, chordKeycaps(binding, host.shortcuts.platform))
      return true
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      failures.push(`${COMMAND_IDS[key]} (${formatChord(binding)}): ${detail}`)
      return false
    }
  }

  for (const key of Object.keys(COMMAND_IDS) as CommandKey[]) {
    const configured = chords[key]
    if (register(key, configured)) continue
    // Retry once with the built-in chord so this command still works.
    const fallback = parseChord(DEFAULT_SHORTCUTS[key])
    if (fallback !== null) register(key, fallback)
  }

  host.reportError(failures.length === 0 ? null : failures.join('; '))
  return () => {
    for (const dispose of disposers) dispose()
    for (const key of Object.keys(COMMAND_IDS) as CommandKey[]) setKeycaps(key, [])
  }
}

/** The action each command runs. */
const ACTION_OF: Readonly<Record<CommandKey, CommandAction>> = {
  panel: 'open',
  workspace: 'workspace',
  repo: 'repo',
  search: 'search',
}

/** Search aliases, so the command palette can find each one by name. */
const ALIASES_OF: Readonly<Record<CommandKey, readonly string[]>> = {
  panel: ['run scripts', 'scripts', 'run script'],
  workspace: ['workspace', 'switch workspace', 'run scripts workspace'],
  repo: ['repository', 'switch repository', 'run scripts repo'],
  search: ['search scripts', 'find script', 'run scripts search'],
}