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

/**
 * Identity of one OS process.
 *
 * A pid alone is not an identity: macOS reuses pids, so recognising a process a
 * previous Host left behind needs the command line and the directory it runs in
 * as well.
 */
export interface ProcIdentity {
  readonly pid: number
  readonly pgid: number | null
  readonly command: string
  readonly cwd: string | null
}

/** One row of the Host's process table. */
export interface ProcRow {
  readonly pid: number
  readonly ppid: number
  readonly pgid: number | null
  readonly command: string
}

/**
 * One run as it is written to the on-disk ledger.
 *
 * `tracked` is the point of the record: a script that spawns its children
 * detached puts them in process groups this plugin never owned, so the only way
 * to find them again after the Host dies is to have written them down first.
 */
export interface RunLedgerEntry {
  /** Record format; a reader drops anything it does not recognise. */
  readonly version: 1
  /** Run identity, also the ledger file's name. */
  readonly id: string
  /** One per plugin load, so a reload's leftovers are distinguishable. */
  readonly bootId: string
  /** Host process that launched the run. */
  readonly hostPid: number
  readonly dir: string
  readonly repoName: string
  readonly repoRelPath: string
  readonly packageRelPath: string
  readonly script: string
  readonly packageManager: PackageManager
  readonly startedAt: number
  readonly endedAt: number | null
  /** The process the plugin itself started, and the group it leads. */
  readonly root: ProcIdentity
  /** Descendants seen while the run was alive, including detached grandchildren. */
  readonly tracked: readonly ProcIdentity[]
  /** Loopback ports the run announced, kept as evidence rather than a target. */
  readonly ports: readonly number[]
  readonly updatedAt: number
  /** Set when the user hid this entry; it stays hidden on later launches. */
  readonly dismissedAt: number | null
}

/**
 * How one ledger record relates to the Host reading it.
 *
 * A record whose Host is still running is never an orphan — two Harness windows
 * can hold a test and a production server at the same time, and reaping one from
 * the other would be data loss.
 */
export type OrphanState = 'orphan' | 'reload-leftover' | 'stale'

/** One candidate process of a leftover run, with the evidence it is the same one. */
export interface OrphanPid {
  readonly pid: number
  readonly pgid: number | null
  readonly command: string
  readonly cwd: string | null
  readonly alive: boolean
  /** The live process matched the command and directory the ledger recorded. */
  readonly verified: boolean
}

/** One leftover run, as the panel lists it. */
export interface OrphanSummary {
  readonly id: string
  readonly state: OrphanState
  /** True only when every listed pid is still the process the ledger recorded. */
  readonly verified: boolean
  readonly repoName: string
  readonly repoRelPath: string
  readonly packageRelPath: string
  readonly script: string
  readonly dir: string
  readonly startedAt: number
  readonly endedAt: number | null
  readonly hostPid: number
  readonly hostAlive: boolean
  /** Loopback ports the run announced while it lived; evidence, not a target. */
  readonly ports: readonly number[]
  readonly pids: readonly OrphanPid[]
  /** Why this entry cannot be reaped, when it cannot. */
  readonly blocked: string | null
}

/** One listener found on a configured port; listed, never reaped from here. */
export interface PortAdvisory {
  readonly pid: number
  readonly port: number
  readonly command: string
  readonly cwd: string | null
}

/** `GET /orphans` payload. */
export interface OrphanList {
  readonly orphans: readonly OrphanSummary[]
  readonly advisories: readonly PortAdvisory[]
}

/** Result of reaping one leftover run. */
export type ReapOutcome =
  | {
    readonly id: string
    readonly ok: true
    /** Pids that received SIGTERM. */
    readonly signalled: readonly number[]
    /** Pids that were still alive after the grace period and got SIGKILL. */
    readonly killed: readonly number[]
  }
  | {
    readonly id: string
    readonly ok: false
    readonly code: 'orphan-not-found' | 'orphan-refused'
    readonly message: string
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
  | 'orphans-unavailable'
  | 'orphan-not-found'
  | 'orphan-refused'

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
