/** Host plugin configuration, declared as a Schemastery object so DSH projects field forms. */
import Schema from '@deepseek-ai/schemastery'
import type { PackageManagerChoice } from './protocol.ts'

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
})