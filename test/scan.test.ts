/** Workspace scanning: repository discovery, package grouping, and bounds. */
import assert from 'node:assert/strict'
import { mkdir, symlink } from 'node:fs/promises'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { scanWorkspace } from '../src/scan.ts'
import {
  markGit, removeDirectory, tempDirectory, testConfig, writeFileAt, writeManifest,
} from './helpers.ts'

describe('scanWorkspace', () => {
  let root = ''

  before(async () => {
    root = await tempDirectory()
  })

  after(async () => {
    await removeDirectory(root)
  })

  test('treats a monorepo as one repository and groups its packages', async () => {
    const monorepo = path.join(root, 'monorepo')
    await markGit(monorepo)
    await writeManifest(monorepo, '', { build: 'vite build' })
    await writeManifest(monorepo, 'apps/web', { dev: 'vite', build: 'vite build' })
    await writeManifest(monorepo, 'packages/ui', { test: 'vitest run' })

    const result = await scanWorkspace(monorepo, testConfig())

    assert.equal(result.repos.length, 1)
    const repo = result.repos[0]
    assert.ok(repo)
    assert.equal(repo.name, 'monorepo')
    assert.equal(repo.relPath, '')
    assert.deepEqual(repo.packages.map(pkg => pkg.relPath), ['', 'apps/web', 'packages/ui'])
    assert.deepEqual(repo.packages.map(pkg => pkg.scripts.length), [1, 2, 1])
    assert.equal(result.stats.packages, 3)
    assert.equal(result.stats.scripts, 4)
  })

  test('lists separate top-level repositories side by side', async () => {
    const workspace = path.join(root, 'workspace')
    for (const name of ['alpha', 'beta']) {
      await markGit(workspace, name)
      await writeManifest(workspace, name, { start: 'node index.js' })
    }
    await writeManifest(workspace, 'not-a-repo', { start: 'node index.js' })

    const result = await scanWorkspace(workspace, testConfig())

    assert.deepEqual(result.repos.map(repo => repo.name), ['alpha', 'beta'])
    assert.equal(result.repos.every(repo => repo.relPath === repo.name), true)
  })

  test('includes non-Git folders only when asked', async () => {
    const workspace = path.join(root, 'mixed')
    await markGit(workspace, 'git-repo')
    await writeManifest(workspace, 'git-repo', { start: 'node index.js' })
    await writeManifest(workspace, 'plain-folder', { start: 'node index.js' })

    const withoutPlain = await scanWorkspace(workspace, testConfig())
    assert.deepEqual(withoutPlain.repos.map(repo => repo.name), ['git-repo'])

    const withPlain = await scanWorkspace(workspace, testConfig({ includeNonGitFolders: true }))
    assert.deepEqual(withPlain.repos.map(repo => repo.name), ['git-repo', 'plain-folder'])
  })

  test('skips build output, dependencies, and symlinked directories', async () => {
    const workspace = path.join(root, 'skips')
    await markGit(workspace)
    await writeManifest(workspace, '', { start: 'node index.js' })
    await writeManifest(workspace, 'node_modules/left-pad', { build: 'node build.js' })
    await writeManifest(workspace, 'dist', { build: 'node build.js' })
    await writeManifest(workspace, 'coverage', { report: 'node report.js' })
    await writeManifest(workspace, 'apps/real', { dev: 'vite' })
    await mkdir(path.join(workspace, 'target'), { recursive: true })
    await symlink(path.join(workspace, 'apps/real'), path.join(workspace, 'target/linked'), 'dir')

    const result = await scanWorkspace(workspace, testConfig())

    const paths = result.repos[0]?.packages.map(pkg => pkg.relPath) ?? []
    assert.deepEqual(paths, ['', 'apps/real'])
  })

  test('does not fold a nested repository into its parent', async () => {
    const workspace = path.join(root, 'nested')
    await markGit(workspace, 'outer')
    await writeManifest(workspace, 'outer', { start: 'node index.js' })
    await markGit(workspace, 'outer/inner')
    await writeManifest(workspace, 'outer/inner', { start: 'node index.js' })

    const result = await scanWorkspace(workspace, testConfig())

    assert.equal(result.repos.length, 1)
    assert.deepEqual(result.repos[0]?.packages.map(pkg => pkg.relPath), [''])
  })

  test('detects the package manager from the manifest, then from lock files', async () => {
    const workspace = path.join(root, 'managers')
    await markGit(workspace)
    await writeFileAt(workspace, 'pnpm-lock.yaml', 'lockfileVersion: 9\n')
    await writeManifest(workspace, '', { start: 'node index.js' }, { packageManager: 'yarn@4.1.0' })
    await writeManifest(workspace, 'inherits', { start: 'node index.js' })

    const result = await scanWorkspace(workspace, testConfig())
    const byPath = new Map(result.repos[0]?.packages.map(pkg => [pkg.relPath, pkg.packageManager]))

    assert.equal(byPath.get(''), 'yarn')
    assert.equal(byPath.get('inherits'), 'pnpm')
  })

  test('orders everyday scripts first and the rest alphabetically', async () => {
    const workspace = path.join(root, 'ordering')
    await markGit(workspace)
    await writeManifest(workspace, '', {
      zeta: 'node zeta.js',
      build: 'node build.js',
      alpha: 'node alpha.js',
      dev: 'node dev.js',
    })

    const result = await scanWorkspace(workspace, testConfig())
    assert.deepEqual(result.repos[0]?.packages[0]?.scripts.map(script => script.name), ['dev', 'build', 'alpha', 'zeta'])
  })

  test('reports truncation when a bound is hit', async () => {
    const workspace = path.join(root, 'bounded')
    await markGit(workspace)
    const scripts: Record<string, string> = {}
    for (let index = 0; index < 10; index += 1) scripts[`script-${String(index)}`] = 'node index.js'
    await writeManifest(workspace, '', scripts)

    const result = await scanWorkspace(workspace, testConfig({ maxScriptsPerPackage: 3 }))

    assert.equal(result.truncated, true)
    assert.equal(result.repos[0]?.packages[0]?.scripts.length, 3)
  })

  test('ignores a manifest that is not valid JSON and keeps scanning', async () => {
    const workspace = path.join(root, 'broken')
    await markGit(workspace)
    await writeFileAt(workspace, 'broken/package.json', '{ not json')
    await writeManifest(workspace, 'healthy', { start: 'node index.js' })

    const result = await scanWorkspace(workspace, testConfig())

    assert.deepEqual(result.repos[0]?.packages.map(pkg => pkg.relPath), ['healthy'])
    assert.equal(result.warnings.length > 0, true)
  })

  test('ignores a package without scripts', async () => {
    const workspace = path.join(root, 'no-scripts')
    await markGit(workspace)
    await writeManifest(workspace, 'empty', {})
    await writeManifest(workspace, 'blank', { start: '   ' })
    await writeManifest(workspace, 'real', { start: 'node index.js' })

    const result = await scanWorkspace(workspace, testConfig())
    assert.deepEqual(result.repos[0]?.packages.map(pkg => pkg.relPath), ['real'])
  })
})