/** Shared fixtures for the scan and run tests. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { RunScriptsConfig } from '../src/config.ts'

/** A configuration with production defaults and optional overrides. */
export function testConfig(overrides: Partial<RunScriptsConfig> = {}): RunScriptsConfig {
  return {
    scanDepth: 4,
    maxRepos: 80,
    maxPackagesPerRepo: 100,
    maxScriptsPerPackage: 200,
    maxConcurrentRuns: 4,
    maxRetainedRuns: 20,
    includeNonGitFolders: false,
    packageManager: 'auto',
    scanTimeoutMs: 12000,
    scanCacheSeconds: 20,
    retainFinishedSeconds: 60,
    retainFailedSeconds: 900,
    logLines: 400,
    orphanPolicy: 'notify',
    orphanGraceMs: 2000,
    orphanRetentionHours: 72,
    shortcutPanel: 'primary+shift+KeyR',
    shortcutWorkspace: 'primary+shift+KeyE',
    shortcutRepo: 'primary+shift+KeyK',
    shortcutSearch: 'primary+shift+KeyS',
    ...overrides,
  }
}

/** Create one owned temporary directory. */
export async function tempDirectory(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), 'dsh-run-scripts-'))
}

/** Remove one temporary directory. */
export async function removeDirectory(directory: string): Promise<void> {
  await rm(directory, { recursive: true, force: true })
}

/** Write one file, creating its parent directories. */
export async function writeFileAt(root: string, relative: string, content: string): Promise<void> {
  const target = path.join(root, relative)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, content, 'utf8')
}

/** Write one manifest with the given scripts. */
export async function writeManifest(
  root: string,
  relativeDirectory: string,
  scripts: Record<string, string>,
  extra: Record<string, unknown> = {},
): Promise<void> {
  const directory = path.join(root, relativeDirectory)
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({ name: relativeDirectory.replaceAll('/', '-') || 'root', scripts, ...extra }, null, 2), 'utf8')
}

/** Mark one directory as a Git repository. */
export async function markGit(root: string, relativeDirectory = ''): Promise<void> {
  await mkdir(path.join(root, relativeDirectory, '.git'), { recursive: true })
}

/** Wait until `probe` returns a value, or throw after the deadline. */
export async function waitFor<T>(probe: () => T | undefined | null | false, timeoutMs = 15000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = probe()
    if (value !== undefined && value !== null && value !== false) return value
    if (Date.now() > deadline) throw new Error('waitFor: deadline exceeded')
    await new Promise(resolve => setTimeout(resolve, 40))
  }
}
