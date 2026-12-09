/**
 * Host/Client shared vocabulary for the run-scripts plugin.
 *
 * Everything here is plain JSON: the Host answers these shapes over its own
 * fetch routes and the browser half renders them without client packages.
 */

/** Package manager a repository's scripts are launched with. */
export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun'

/** The `packageManager` knob also accepts automatic detection. */
export type PackageManagerChoice = 'auto' | PackageManager

/** One `scripts` entry of one `package.json`. */
export interface ScriptEntry {
  /** Script name, as written in `package.json`. */
  readonly name: string
  /** Command string, shown as a preview and never executed directly. */
  readonly command: string
}

/** One directory holding a `package.json` with a non-empty `scripts` map. */
export interface PackageEntry {
  /** Directory basename, used when a repository has more than one package. */
  readonly name: string
  /** `package.json` `name`, when the manifest declares one. */
  readonly packageName: string | null
  /** Path relative to the repository root, `/`-separated; empty for the root package. */
  readonly relPath: string
  /** Absolute directory scripts run in. */
  readonly dir: string
  /** Package manager resolved for this package. */
  readonly packageManager: PackageManager
  /** Scripts in display order. */
  readonly scripts: readonly ScriptEntry[]
}

/** One Git repository discovered under the workspace root. */
export interface RepoEntry {
  /** Directory basename, the display name. */
  readonly name: string
  /** Path relative to the workspace root, `/`-separated; empty when the root is the repository. */
  readonly relPath: string
  /** Absolute repository directory. */
  readonly dir: string
  /** Packages with scripts, root package first. */
  readonly packages: readonly PackageEntry[]
}

/** Aggregate counts for the panel's header line. */
export interface ScanStats {
  readonly repos: number
  readonly packages: number
  readonly scripts: number
}

/** Result of one workspace scan. */
export interface ScanResult {
  readonly root: string
  readonly repos: readonly RepoEntry[]
  readonly stats: ScanStats
  /** True when a configured bound stopped the walk. */
  readonly truncated: boolean
  /** Human-readable, already-localized-by-the-Client notes about skipped paths. */
  readonly warnings: readonly string[]
  /** Epoch milliseconds of the scan. */
  readonly scannedAt: number
}

/** Lifecycle of one launched script. */
export type RunStatus = 'running' | 'success' | 'failed' | 'stopped'

/** One launched script, as the browser half sees it. */
export interface RunSummary {
  readonly id: string
  readonly repoName: string
  readonly repoRelPath: string
  readonly packageRelPath: string
  readonly packageName: string | null
  readonly script: string
  /** Human-readable command line, the package manager plus `run <script>`. */
  readonly command: string
  readonly status: RunStatus
  readonly exitCode: number | null
  /** Loopback URL detected in the output, for the preview action. */
  readonly previewUrl: string | null
  /** Most recent non-empty output line, used for the card's failure notice. */
  readonly lastLine: string | null
  /** Lines this run has printed so far; `0` means the log view has nothing to show. */
  readonly outputLines: number
  readonly startedAt: number
  readonly endedAt: number | null
}

/** One retained output line, tagged with the stream that produced it. */
export interface RunLogLine {
  readonly text: string
  readonly stream: 'stdout' | 'stderr'
}

/** The output tail of one run, plus the identity the log view renders around it. */
export interface RunLog {
  readonly id: string
  readonly command: string
  readonly repoName: string
  readonly repoRelPath: string
  readonly packageRelPath: string
  readonly script: string
  readonly status: RunStatus
  readonly exitCode: number | null
  readonly lines: readonly RunLogLine[]
  /** True when older lines were dropped, so the view can say the tail is partial. */
  readonly truncated: boolean
  /** Lines ever printed, which can exceed `lines.length`. */
  readonly total: number
}

/** One workspace the browser half may scan and run in. */
export interface WorkspaceOption {
  readonly id: string
  readonly title: string
  readonly path: string
}

/** One option's live value and whether this profile can write it. */
export interface ConfigSnapshot {
  readonly values: Record<string, JsonConfigValue>
  readonly editable: boolean
}

/** A configuration value as the browser half exchanges it. */
export type JsonConfigValue = number | boolean | string

/** The chords this profile is configured to use, as configured strings. */
export interface ShortcutConfig {
  readonly panel: string
  readonly workspace: string
  readonly repo: string
  readonly search: string
}

/** `GET /state` payload. */
export interface StateSnapshot {
  readonly workspaces: readonly WorkspaceOption[]
  readonly runs: readonly RunSummary[]
  readonly version: string
  readonly shortcuts: ShortcutConfig
}

/** Error codes the routes answer with. */
export type RouteErrorCode =
  | 'bad-request'
  | 'workspace-not-allowed'
  | 'invalid-package-dir'
  | 'script-not-found'
  | 'too-many-runs'
  | 'run-not-found'
  | 'scan-failed'
  | 'spawn-failed'
  | 'config-failed'

/** Successful route envelope. */
export interface RouteOk<T> {
  readonly ok: true
  readonly value: T
}

/** Failed route envelope. */
export interface RouteErr {
  readonly ok: false
  readonly error: { readonly code: RouteErrorCode; readonly message: string }
}

/** Every route's response envelope. */
export type RouteResult<T> = RouteOk<T> | RouteErr