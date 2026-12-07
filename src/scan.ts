/**
 * Workspace scan: every Git repository under the workspace root, and inside
 * each one every `package.json` that declares a non-empty `scripts` map.
 *
 * A repository is one top-level entry even when it is a monorepo; its
 * sub-packages are grouped under it, because a script always runs in the
 * directory that owns its `package.json`. Directories that only confuse a walk
 * (`node_modules`, build output, caches) are skipped, as are symlinked
 * directories and nested Git repositories.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { RunScriptsConfig } from './config.ts'
import type { PackageEntry, PackageManager, RepoEntry, ScanResult, ScriptEntry } from './protocol.ts'

/** Directory names that never hold project sources worth scanning. */
const SKIPPED_DIRECTORIES = new Set([
  '.git', '.hg', '.svn', '.cache', '.turbo', '.next', '.nuxt', '.output', '.parcel-cache',
  '.pnpm-store', '.yarn', 'node_modules', 'bower_components', 'jspm_packages',
  'dist', 'build', 'out', 'coverage', 'vendor', 'Pods', 'DerivedData',
])

/** Script names shown before the alphabetical tail. */
const LEADING_SCRIPTS = [
  'dev', 'start', 'serve', 'develop', 'watch', 'build', 'preview',
  'test', 'test:unit', 'test:e2e', 'lint', 'typecheck', 'format',
]

/** Lock files that identify a package manager, in priority order. */
const LOCKFILES: readonly (readonly [string, PackageManager])[] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lockb', 'bun'],
  ['bun.lock', 'bun'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
]

/** Largest `package.json` read; anything bigger is reported instead of parsed. */
const MAX_MANIFEST_BYTES = 256 * 1024

/** Where a manifest parse reports problems and bound hits. */
export interface ManifestSink {
  warn(message: string): void
  truncate(): void
}

/** Shared bound on one scan: entry limits plus a wall-clock deadline. */
class ScanBudget implements ManifestSink {
  repos = 0
  packages = 0
  scripts = 0
  truncated = false
  readonly warnings: string[] = []

  constructor(private readonly config: RunScriptsConfig, private readonly deadline: number) {}

  get expired(): boolean {
    return Date.now() >= this.deadline
  }

  warn(message: string): void {
    if (this.warnings.length < 24) this.warnings.push(message)
  }

  truncate(): void {
    this.truncated = true
  }

  takeRepo(): boolean {
    if (this.repos >= this.config.maxRepos) {
      this.truncated = true
      return false
    }
    this.repos += 1
    return true
  }

  takePackage(): boolean {
    if (this.packages >= this.config.maxPackagesPerRepo) {
      this.truncated = true
      return false
    }
    this.packages += 1
    return true
  }
}

/** Answer whether one absolute path exists, swallowing permission failures. */
async function exists(target: string): Promise<boolean> {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

/** Read one directory's entries, or `[]` when it is unreadable. */
async function entriesOf(directory: string): Promise<{ name: string; directory: boolean; symlink: boolean }[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true })
    return entries.map(entry => ({
      name: entry.name,
      directory: entry.isDirectory(),
      symlink: entry.isSymbolicLink(),
    }))
  } catch {
    return []
  }
}

/** Sort scripts so the everyday commands lead and the rest stay alphabetical. */
function orderScripts(scripts: ScriptEntry[]): ScriptEntry[] {
  const rank = (name: string): number => {
    const index = LEADING_SCRIPTS.indexOf(name)
    return index === -1 ? LEADING_SCRIPTS.length : index
  }
  return [...scripts].sort((left, right) => {
    const byRank = rank(left.name) - rank(right.name)
    if (byRank !== 0) return byRank
    return left.name.localeCompare(right.name)
  })
}

/** Resolve the package manager from the manifest declaration, then lock files. */
async function detectPackageManager(packageDir: string, repoRoot: string, declared: unknown): Promise<PackageManager> {
  if (typeof declared === 'string') {
    const name = declared.split('@')[0]?.trim()
    if (name === 'npm' || name === 'pnpm' || name === 'yarn' || name === 'bun') return name
  }
  let current = packageDir
  for (;;) {
    for (const [file, manager] of LOCKFILES) {
      if (await exists(path.join(current, file))) return manager
    }
    if (current === repoRoot) break
    const parent = path.dirname(current)
    if (parent === current || !parent.startsWith(repoRoot)) break
    current = parent
  }
  return 'npm'
}

/** One parsed manifest that carries runnable scripts. */
interface RunnableManifest {
  readonly scripts: ScriptEntry[]
  readonly packageName: string | null
  readonly declaredManager: unknown
}

/** Parse one `package.json`, or explain why it was skipped. */
async function readManifest(
  directory: string,
  config: RunScriptsConfig,
  sink: ManifestSink,
): Promise<RunnableManifest | null> {
  const file = path.join(directory, 'package.json')
  let size: number
  try {
    const info = await stat(file)
    if (!info.isFile()) return null
    size = info.size
  } catch {
    return null
  }
  if (size > MAX_MANIFEST_BYTES) {
    sink.warn(`${path.basename(directory)}/package.json is too large to scan`)
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(file, 'utf8'))
  } catch {
    sink.warn(`${path.basename(directory)}/package.json is not valid JSON`)
    return null
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const manifest = parsed as Record<string, unknown>
  const rawScripts = manifest.scripts
  if (rawScripts === null || typeof rawScripts !== 'object' || Array.isArray(rawScripts)) return null
  const scripts: ScriptEntry[] = []
  for (const [name, command] of Object.entries(rawScripts as Record<string, unknown>)) {
    if (typeof command !== 'string' || command.trim() === '') continue
    if (scripts.length >= config.maxScriptsPerPackage) {
      sink.truncate()
      break
    }
    scripts.push({ name, command })
  }
  if (scripts.length === 0) return null
  return {
    scripts: orderScripts(scripts),
    packageName: typeof manifest.name === 'string' && manifest.name.trim() !== '' ? manifest.name : null,
    declaredManager: manifest.packageManager,
  }
}

/** A sink that discards diagnostics, for single-package inspection. */
const QUIET_SINK: ManifestSink = { warn: () => {}, truncate: () => {} }

/**
 * Inspect exactly one package directory, without a scan.
 * @param dir - absolute package directory.
 * @param repoRoot - absolute repository root the package must stay inside.
 * @param config - manifest limits.
 * @returns the package entry, or `null` when it declares no runnable script.
 */
export async function inspectPackage(dir: string, repoRoot: string, config: RunScriptsConfig): Promise<PackageEntry | null> {
  const manifest = await readManifest(dir, config, QUIET_SINK)
  if (manifest === null) return null
  return {
    name: path.basename(dir),
    packageName: manifest.packageName,
    relPath: path.relative(repoRoot, dir).split(path.sep).join('/'),
    dir,
    packageManager: await detectPackageManager(dir, repoRoot, manifest.declaredManager),
    scripts: manifest.scripts,
  }
}

/** Collect the packages of one repository with a bounded depth-first walk. */
async function collectPackages(repo: { dir: string; name: string; relPath: string }, budget: ScanBudget, config: RunScriptsConfig): Promise<PackageEntry[]> {
  const packages: PackageEntry[] = []
  const visited = new Set<string>()
  const queue: { dir: string; depth: number }[] = [{ dir: repo.dir, depth: 0 }]
  while (queue.length > 0) {
    if (budget.expired) {
      budget.truncated = true
      budget.warn(`${repo.name}: scan stopped at its time limit`)
      break
    }
    const next = queue.shift()
    if (next === undefined) break
    const { dir, depth } = next
    if (visited.has(dir)) continue
    visited.add(dir)
    if (packages.length >= config.maxPackagesPerRepo) {
      budget.truncated = true
      budget.warn(`${repo.name}: package limit reached`)
      break
    }
    const manifest = await readManifest(dir, config, budget)
    if (manifest !== null && budget.takePackage()) {
      const relPath = path.relative(repo.dir, dir).split(path.sep).join('/')
      packages.push({
        name: path.basename(dir),
        packageName: manifest.packageName,
        relPath,
        dir,
        packageManager: await detectPackageManager(dir, repo.dir, manifest.declaredManager),
        scripts: manifest.scripts,
      })
      budget.scripts += manifest.scripts.length
    }
    if (depth >= config.scanDepth) continue
    for (const entry of await entriesOf(dir)) {
      if (!entry.directory || entry.symlink) continue
      if (SKIPPED_DIRECTORIES.has(entry.name)) continue
      const child = path.join(dir, entry.name)
      // A nested repository is its own top-level entry; never fold it into a parent.
      if (await exists(path.join(child, '.git'))) continue
      queue.push({ dir: child, depth: depth + 1 })
    }
  }
  packages.sort((left, right) => orderPackagePaths(left.relPath, right.relPath))
  return packages
}

/** Root package first, then sub-packages ordered by path. */
function orderPackagePaths(left: string, right: string): number {
  if (left === right) return 0
  if (left === '') return -1
  if (right === '') return 1
  return left.localeCompare(right)
}

/** One candidate top-level entry. */
interface RepoCandidate {
  readonly dir: string
  readonly name: string
  readonly relPath: string
}

/** Find every top-level entry that counts as a repository for this scan. */
async function findRepositories(root: string, config: RunScriptsConfig, budget: ScanBudget): Promise<RepoCandidate[]> {
  const found: RepoCandidate[] = []
  const rootIsRepo = await exists(path.join(root, '.git'))
  if (rootIsRepo) {
    found.push({ dir: root, name: path.basename(root), relPath: '' })
  } else if (config.includeNonGitFolders && await exists(path.join(root, 'package.json'))) {
    found.push({ dir: root, name: path.basename(root), relPath: '' })
  }
  for (const entry of await entriesOf(root)) {
    if (!entry.directory || entry.symlink) continue
    if (SKIPPED_DIRECTORIES.has(entry.name)) continue
    const dir = path.join(root, entry.name)
    const isRepo = await exists(path.join(dir, '.git'))
    if (!isRepo) {
      if (!config.includeNonGitFolders) continue
      if (!await exists(path.join(dir, 'package.json'))) continue
    }
    found.push({ dir, name: entry.name, relPath: entry.name })
  }
  found.sort((left, right) => left.relPath.localeCompare(right.relPath))
  return found
}

/**
 * Scan one workspace root.
 * @param root - absolute workspace directory, already validated by the caller.
 * @param config - bounds and package-manager preference.
 * @param signal - caller lifetime; aborts the walk between directories.
 * @returns repositories, aggregate counts, and any truncation notes.
 */
export async function scanWorkspace(root: string, config: RunScriptsConfig, signal?: AbortSignal): Promise<ScanResult> {
  const budget = new ScanBudget(config, Date.now() + config.scanTimeoutMs)
  const candidates = await findRepositories(root, config, budget)
  const repos: RepoEntry[] = []
  for (const candidate of candidates) {
    if (signal?.aborted || budget.expired) {
      budget.truncated = true
      break
    }
    if (!budget.takeRepo()) break
    const packages = await collectPackages(candidate, budget, config)
    if (packages.length === 0) {
      budget.repos -= 1
      continue
    }
    repos.push({ ...candidate, packages })
  }
  const packages = repos.reduce((total, repo) => total + repo.packages.length, 0)
  const scripts = repos.reduce(
    (total, repo) => total + repo.packages.reduce((inner, pkg) => inner + pkg.scripts.length, 0),
    0,
  )
  return {
    root,
    repos,
    stats: { repos: repos.length, packages, scripts },
    truncated: budget.truncated,
    warnings: budget.warnings,
    scannedAt: Date.now(),
  }
}