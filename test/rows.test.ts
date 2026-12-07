/** The keyboard row chain: ordering, collapse, and movement. */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { PackageEntry, RepoEntry } from '../src/protocol.ts'
import {
  buildRowChain, firstRow, hasRow, indexOfRow, lastRow, packageKey, recentPairs, rowKey, stepRow,
} from '../src/client/rows.ts'

/** Build one package with the given script names. */
function pkg(relPath: string, scripts: string[]): PackageEntry {
  return {
    name: relPath === '' ? 'root' : relPath,
    packageName: null,
    relPath,
    dir: `/repo/${relPath}`,
    packageManager: 'npm',
    scripts: scripts.map(name => ({ name, command: `run ${name}` })),
  }
}

/** Build one repository. */
function repo(relPath: string, packages: PackageEntry[]): RepoEntry {
  return { name: relPath === '' ? 'root' : relPath, relPath, dir: `/repo/${relPath}`, packages }
}

/** Build one package with N generated script names. */
function pkgWithN(relPath: string, count: number): PackageEntry {
  return pkg(relPath, Array.from({ length: count }, (_, index) => `s${String(index)}`))
}

/** The two-repository fixture used by most cases. */
const MONOREPO = repo('marketing', [
  pkg('', ['build']),
  pkg('apps/web', ['dev', 'test']),
  pkg('apps/admin', ['dev']),
])
const SINGLE = repo('plain', [pkg('', ['start', 'lint'])])

/** Row keys of a chain, for readable assertions. */
function keys(chain: ReturnType<typeof buildRowChain>): string[] {
  return chain.map(rowKey)
}

describe('buildRowChain', () => {
  test('a closed repository contributes only its header', () => {
    const chain = buildRowChain({ repos: [SINGLE, MONOREPO], expandedRepos: [], collapsedPackages: [], searching: false })
    assert.deepEqual(keys(chain), ['repo\u0000plain', 'repo\u0000marketing'])
  })

  test('an open single-package repository lists its scripts without a package row', () => {
    const chain = buildRowChain({ repos: [SINGLE], expandedRepos: ['plain'], collapsedPackages: [], searching: false })
    assert.deepEqual(keys(chain), [
      'repo\u0000plain',
      'script\u0000plain\u0000\u0000start',
      'script\u0000plain\u0000\u0000lint',
    ])
  })

  test('an open monorepo lists every package header before its scripts', () => {
    const chain = buildRowChain({ repos: [MONOREPO], expandedRepos: ['marketing'], collapsedPackages: [], searching: false })
    assert.deepEqual(keys(chain), [
      'repo\u0000marketing',
      'package\u0000marketing\u0000',
      'script\u0000marketing\u0000\u0000build',
      'package\u0000marketing\u0000apps/web',
      'script\u0000marketing\u0000apps/web\u0000dev',
      'script\u0000marketing\u0000apps/web\u0000test',
      'package\u0000marketing\u0000apps/admin',
      'script\u0000marketing\u0000apps/admin\u0000dev',
    ])
  })

  test('a collapsed package keeps its header and drops its scripts', () => {
    const chain = buildRowChain({
      repos: [MONOREPO],
      expandedRepos: ['marketing'],
      collapsedPackages: [packageKey('marketing', 'apps/web')],
      searching: false,
    })
    assert.deepEqual(keys(chain), [
      'repo\u0000marketing',
      'package\u0000marketing\u0000',
      'script\u0000marketing\u0000\u0000build',
      'package\u0000marketing\u0000apps/web',
      'package\u0000marketing\u0000apps/admin',
      'script\u0000marketing\u0000apps/admin\u0000dev',
    ])
  })

  test('searching forces every group open', () => {
    const chain = buildRowChain({
      repos: [MONOREPO],
      expandedRepos: [],
      collapsedPackages: [packageKey('marketing', 'apps/web')],
      searching: true,
    })
    assert.equal(hasRow(chain, 'script\u0000marketing\u0000apps/web\u0000dev'), true)
    assert.equal(hasRow(chain, 'script\u0000marketing\u0000\u0000build'), true)
  })

  test('a package without scripts contributes nothing', () => {
    const chain = buildRowChain({
      repos: [repo('thin', [pkg('', []), pkg('apps/x', ['dev'])])],
      expandedRepos: ['thin'],
      collapsedPackages: [],
      searching: false,
    })
    // A package with no scripts is not a row at all: there is nothing to open.
    assert.deepEqual(keys(chain), [
      'repo\u0000thin',
      'package\u0000thin\u0000apps/x',
      'script\u0000thin\u0000apps/x\u0000dev',
    ])
  })
})

describe('movement', () => {
  const chain = buildRowChain({ repos: [SINGLE, MONOREPO], expandedRepos: ['plain', 'marketing'], collapsedPackages: [], searching: false })

  test('steps forward and backward across packages and repositories', () => {
    assert.equal(rowKey(stepRow(chain, 'repo\u0000plain', 1) ?? firstRow(chain) as never), 'script\u0000plain\u0000\u0000start')
    assert.equal(rowKey(stepRow(chain, 'script\u0000plain\u0000\u0000lint', 1) ?? firstRow(chain) as never), 'repo\u0000marketing')
    assert.equal(rowKey(stepRow(chain, 'repo\u0000marketing', -1) ?? firstRow(chain) as never), 'script\u0000plain\u0000\u0000lint')
  })

  test('does not wrap at either end', () => {
    assert.equal(stepRow(chain, rowKey(firstRow(chain) as never), -1), null)
    assert.equal(stepRow(chain, rowKey(lastRow(chain) as never), 1), null)
  })

  test('an unknown key has no neighbour', () => {
    assert.equal(indexOfRow(chain, 'script\u0000ghost\u0000\u0000x'), -1)
    assert.equal(stepRow(chain, 'script\u0000ghost\u0000\u0000x', 1), null)
    assert.equal(hasRow(chain, 'script\u0000ghost\u0000\u0000x'), false)
  })

  test('first and last rows are the chain ends', () => {
    assert.equal(rowKey(firstRow(chain) as never), 'repo\u0000plain')
    assert.equal(rowKey(lastRow(chain) as never), 'script\u0000marketing\u0000apps/admin\u0000dev')
  })

  test('an empty chain has no rows', () => {
    const empty = buildRowChain({ repos: [], expandedRepos: [], collapsedPackages: [], searching: false })
    assert.equal(firstRow(empty), null)
    assert.equal(lastRow(empty), null)
    assert.equal(hasRow(empty, 'repo\u0000x'), false)
  })
})
describe('recent rows', () => {
  /** Recent commands of the fixture monorepo, newest first. */
  const recent = [
    { repoRelPath: 'marketing', packageRelPath: 'apps/web', script: 'dev', at: 3 },
    { repoRelPath: 'marketing', packageRelPath: '', script: 'build', at: 2 },
    { repoRelPath: 'plain', packageRelPath: '', script: 'lint', at: 1 },
  ]

  test('recent commands sit directly under an open repository header', () => {
    const chain = buildRowChain({
      repos: [MONOREPO],
      expandedRepos: ['marketing'],
      collapsedPackages: [],
      searching: false,
      recent,
    })
    assert.deepEqual(keys(chain).slice(0, 4), [
      'repo\u0000marketing',
      'recent\u0000marketing\u0000apps/web\u0000dev',
      'recent\u0000marketing\u0000\u0000build',
      'package\u0000marketing\u0000',
    ])
  })

  test('a closed repository contributes no recent rows', () => {
    const chain = buildRowChain({
      repos: [MONOREPO],
      expandedRepos: [],
      collapsedPackages: [],
      searching: false,
      recent,
    })
    assert.deepEqual(keys(chain), ['repo\u0000marketing'])
  })

  test('searching hides the recent block because packages render open', () => {
    const chain = buildRowChain({
      repos: [MONOREPO],
      expandedRepos: ['marketing'],
      collapsedPackages: [],
      searching: true,
      recent,
    })
    assert.equal(hasRow(chain, 'recent\u0000marketing\u0000apps/web\u0000dev'), false)
    assert.equal(hasRow(chain, 'script\u0000marketing\u0000apps/web\u0000dev'), true)
  })

  test('recent rows are reachable with the arrow keys', () => {
    const chain = buildRowChain({
      repos: [MONOREPO],
      expandedRepos: ['marketing'],
      collapsedPackages: [],
      searching: false,
      recent,
    })
    const first = stepRow(chain, 'repo\u0000marketing', 1)
    assert.equal(rowKey(first as never), 'recent\u0000marketing\u0000apps/web\u0000dev')
    const second = stepRow(chain, rowKey(first as never), 1)
    assert.equal(rowKey(second as never), 'recent\u0000marketing\u0000\u0000build')
    const back = stepRow(chain, rowKey(second as never), -1)
    assert.equal(rowKey(back as never), 'recent\u0000marketing\u0000apps/web\u0000dev')
  })

  test('recentPairs filters by repository, de-duplicates and skips unknown scripts', () => {
    const pairs = recentPairs(MONOREPO, [
      { repoRelPath: 'marketing', packageRelPath: 'apps/web', script: 'dev', at: 5 },
      { repoRelPath: 'marketing', packageRelPath: 'apps/web', script: 'dev', at: 4 },
      { repoRelPath: 'marketing', packageRelPath: 'apps/gone', script: 'dev', at: 3 },
      { repoRelPath: 'marketing', packageRelPath: '', script: 'absent', at: 2 },
      { repoRelPath: 'plain', packageRelPath: '', script: 'start', at: 1 },
      { repoRelPath: 'marketing', packageRelPath: 'apps/admin', script: 'dev', at: 0 },
    ])
    assert.deepEqual(pairs.map(pair => [pair.pkg.relPath, pair.script.name]), [
      ['apps/web', 'dev'],
      ['apps/admin', 'dev'],
    ])
  })

  test('recentPairs caps the block at six entries', () => {
    const pkg = pkgWithN('apps/many', 10)
    const repo = { ...MONOREPO, packages: [pkg] }
    const entries = Array.from({ length: 10 }, (_, index) => ({
      repoRelPath: repo.relPath,
      packageRelPath: pkg.relPath,
      script: `s${String(index)}`,
      at: index,
    }))
    assert.equal(recentPairs(repo, entries).length, 6)
  })
})
