/** Host plugin configuration, declared as a Schemastery object so DSH projects field forms. */
import Schema from '@deepseek-ai/schemastery'
import { formatChord, parseChord } from './chord.ts'
import type { PackageManagerChoice } from './protocol.ts'

/** Built-in chords, used as schema defaults and as the client's first registration. */
export const DEFAULT_SHORTCUTS = {
  panel: 'primary+shift+KeyR',
  workspace: 'primary+shift+KeyE',
  repo: 'primary+shift+KeyK',
  search: 'primary+shift+KeyS',
} as const

/** The configuration key holding each shortcut. */
export const SHORTCUT_KEYS = ['shortcutPanel', 'shortcutWorkspace', 'shortcutRepo', 'shortcutSearch'] as const

/**
 * What a Host does about processes a previous Host left running.
 *
 * `notify` is the default on purpose: reaping is destructive, and the same
 * machine may legitimately hold a test environment and a production one.
 */
export type OrphanPolicy = 'off' | 'notify' | 'reap'

/** Normalized configuration the Host code reads. */
export interface RunScriptsConfig {
  /** Depth of the package.json walk inside one repository. */
  scanDepth: number
  /** Most repositories reported for one workspace. */
  maxRepos: number
  /** Most packages reported for one repository. */
  maxPackagesPerRepo: number
  /** Most scripts reported for one package. */
  maxScriptsPerPackage: number
  /** Most scripts allowed to run at the same time. */
  maxConcurrentRuns: number
  /** Most finished runs kept after they end, so the browser can observe them. */
  maxRetainedRuns: number
  /** Include top-level directories that hold a package.json but are not Git repositories. */
  includeNonGitFolders: boolean
  /** Package manager used for a package without a detectable one. */
  packageManager: PackageManagerChoice
  /** Bound on one workspace scan, in milliseconds. */
  scanTimeoutMs: number
  /** How long one workspace scan result is reused, in seconds. */
  scanCacheSeconds: number
  /** How long a finished run is kept, in seconds. */
  retainFinishedSeconds: number
  /** How long a failed run is kept, in seconds; its output stays readable that long. */
  retainFailedSeconds: number
  /** Most output lines retained per run, for the log view. */
  logLines: number
  /** What to do with processes a previous Host left running. */
  orphanPolicy: OrphanPolicy
  /** How long a reaped process group gets after SIGTERM before SIGKILL. */
  orphanGraceMs: number
  /** How long a ledger record is kept before the sweep forgets it. */
  orphanRetentionHours: number
  /** Chord that opens the panel from anywhere. */
  shortcutPanel: string
  /** Chord that focuses the workspace picker while the panel is open. */
  shortcutWorkspace: string
  /** Chord that focuses the repository picker while the panel is open. */
  shortcutRepo: string
  /** Chord that focuses the script search box while the panel is open. */
  shortcutSearch: string
}

export const Config: Schema<RunScriptsConfig> = Schema.object({
  scanDepth: Schema.natural().min(1).max(10).default(4)
    .description('How many directory levels inside a repository are scanned for package.json files.'),
  maxRepos: Schema.natural().min(1).max(500).default(80)
    .description('Most repositories reported for one workspace.'),
  maxPackagesPerRepo: Schema.natural().min(1).max(1000).default(100)
    .description('Most packages reported for one repository.'),
  maxScriptsPerPackage: Schema.natural().min(1).max(2000).default(200)
    .description('Most scripts reported for one package.'),
  maxConcurrentRuns: Schema.natural().min(1).max(16).default(4)
    .description('Most scripts allowed to run at the same time.'),
  maxRetainedRuns: Schema.natural().min(1).max(100).default(20)
    .description('Most finished runs kept in memory after they end.'),
  includeNonGitFolders: Schema.boolean().default(false)
    .description('Include top-level folders that hold a package.json but are not Git repositories.'),
  packageManager: Schema.union(['auto', 'npm', 'pnpm', 'yarn', 'bun'] as const).default('auto')
    .description('Package manager used when detection finds nothing.'),
  scanTimeoutMs: Schema.natural().min(1000).max(120000).default(12000)
    .description('Time limit for one workspace scan.'),
  scanCacheSeconds: Schema.natural().min(0).max(600).default(20)
    .description('How long one workspace scan result is reused.'),
  retainFinishedSeconds: Schema.natural().min(0).max(3600).default(60)
    .description('How long a finished run stays visible to the browser half.'),
  retainFailedSeconds: Schema.natural().min(1).max(86400).default(900)
    .description('How long a failed run and its output stay readable.'),
  logLines: Schema.natural().min(1).max(2000).default(400)
    .description('Most output lines kept per run for the log view.'),
  orphanPolicy: Schema.union(['off', 'notify', 'reap'] as const).default('notify')
    .description('What to do with processes a previous Host left running: ignore them, list them, or reap verified ones.'),
  orphanGraceMs: Schema.natural().min(200).max(30000).default(2000)
    .description('How long a leftover process gets after SIGTERM before it is killed.'),
  orphanRetentionHours: Schema.natural().min(1).max(720).default(72)
    .description('How long the on-disk run ledger is kept for leftover detection.'),
  shortcutPanel: Schema.string().default(DEFAULT_SHORTCUTS.panel)
    .description('Chord that opens the panel from anywhere, e.g. primary+shift+KeyR.'),
  shortcutWorkspace: Schema.string().default(DEFAULT_SHORTCUTS.workspace)
    .description('Chord that focuses the workspace picker, e.g. primary+shift+KeyE.'),
  shortcutRepo: Schema.string().default(DEFAULT_SHORTCUTS.repo)
    .description('Chord that focuses the repository picker, e.g. primary+shift+KeyK.'),
  shortcutSearch: Schema.string().default(DEFAULT_SHORTCUTS.search)
    .description('Chord that focuses the script search box, e.g. primary+shift+KeyF.'),
})
/** How one configuration field is validated when the browser half writes it. */
type FieldSpec =
  | { readonly kind: 'int'; readonly min: number; readonly max: number }
  | { readonly kind: 'bool' }
  | { readonly kind: 'enum'; readonly values: readonly string[] }
  | { readonly kind: 'chord' }

/** Every writable field, with the bounds the schema declares. */
export const CONFIG_FIELDS: Readonly<Record<keyof RunScriptsConfig, FieldSpec>> = {
  scanDepth: { kind: 'int', min: 1, max: 10 },
  maxRepos: { kind: 'int', min: 1, max: 500 },
  maxPackagesPerRepo: { kind: 'int', min: 1, max: 1000 },
  maxScriptsPerPackage: { kind: 'int', min: 1, max: 2000 },
  maxConcurrentRuns: { kind: 'int', min: 1, max: 16 },
  maxRetainedRuns: { kind: 'int', min: 1, max: 100 },
  includeNonGitFolders: { kind: 'bool' },
  packageManager: { kind: 'enum', values: ['auto', 'npm', 'pnpm', 'yarn', 'bun'] },
  scanTimeoutMs: { kind: 'int', min: 1000, max: 120000 },
  scanCacheSeconds: { kind: 'int', min: 0, max: 600 },
  retainFinishedSeconds: { kind: 'int', min: 0, max: 3600 },
  retainFailedSeconds: { kind: 'int', min: 1, max: 86400 },
  logLines: { kind: 'int', min: 1, max: 2000 },
  orphanPolicy: { kind: 'enum', values: ['off', 'notify', 'reap'] },
  orphanGraceMs: { kind: 'int', min: 200, max: 30000 },
  orphanRetentionHours: { kind: 'int', min: 1, max: 720 },
  shortcutPanel: { kind: 'chord' },
  shortcutWorkspace: { kind: 'chord' },
  shortcutRepo: { kind: 'chord' },
  shortcutSearch: { kind: 'chord' },
}

/** Outcome of checking one browser-submitted configuration change. */
export type ConfigPatchResult =
  | { readonly ok: true; readonly value: Partial<RunScriptsConfig> }
  | { readonly ok: false; readonly message: string }

/** Answer whether a value is a known field name. */
function isConfigKey(key: string): key is keyof RunScriptsConfig {
  return Object.hasOwn(CONFIG_FIELDS, key)
}

/**
 * Refuse two commands sharing one chord.
 *
 * The shortcuts service throws on overlapping defaults, so a duplicate would
 * turn a configuration save into a failed registration for every command.
 * @param patch - the accepted subset of one change.
 * @returns a message naming the collision, or `null` when every chord is unique.
 */
function findDuplicateChord(patch: Partial<Record<keyof RunScriptsConfig, unknown>>): string | null {
  const seen = new Map<string, string>()
  for (const key of SHORTCUT_KEYS) {
    const value = patch[key]
    if (typeof value !== 'string') continue
    const previous = seen.get(value)
    if (previous !== undefined) return `${previous} and ${key} cannot share ${value}`
    seen.set(value, key)
  }
  return null
}

/**
 * Validate a partial configuration sent by the browser half.
 *
 * Unknown keys and out-of-range values are refused instead of being written, so
 * a bad form submission can never leave the profile with a half-applied config.
 * @param patch - the raw, untrusted body fields.
 * @returns the accepted subset, or the first problem found.
 */
export function validateConfigPatch(patch: Record<string, unknown>): ConfigPatchResult {
  const accepted: Partial<Record<keyof RunScriptsConfig, unknown>> = {}
  for (const [key, raw] of Object.entries(patch)) {
    if (!isConfigKey(key)) return { ok: false, message: `unknown configuration key "${key}"` }
    const spec = CONFIG_FIELDS[key]
    switch (spec.kind) {
      case 'int': {
        if (typeof raw !== 'number' || !Number.isInteger(raw)) {
          return { ok: false, message: `${key} must be an integer` }
        }
        if (raw < spec.min || raw > spec.max) {
          return { ok: false, message: `${key} must be between ${String(spec.min)} and ${String(spec.max)}` }
        }
        accepted[key] = raw
        break
      }
      case 'bool': {
        if (typeof raw !== 'boolean') return { ok: false, message: `${key} must be true or false` }
        accepted[key] = raw
        break
      }
      case 'enum': {
        if (typeof raw !== 'string' || !spec.values.includes(raw)) {
          return { ok: false, message: `${key} must be one of ${spec.values.join(', ')}` }
        }
        accepted[key] = raw
        break
      }
      case 'chord': {
        if (typeof raw !== 'string') return { ok: false, message: `${key} must be a shortcut string` }
        const binding = parseChord(raw)
        if (binding === null) {
          return { ok: false, message: `${key} is not a usable chord (expected e.g. primary+shift+KeyK)` }
        }
        accepted[key] = formatChord(binding)
        break
      }
    }
  }
  const duplicate = findDuplicateChord(accepted)
  if (duplicate !== null) return { ok: false, message: duplicate }
  return { ok: true, value: accepted as Partial<RunScriptsConfig> }
}
