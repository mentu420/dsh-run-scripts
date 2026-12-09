/** The panel's row chain, its pure helpers, and the picker target model. */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { PackageEntry, RepoEntry } from '../src/protocol.ts'
import {
  buildRowChain, filterRecents, filterScripts, firstRow, formatAgo, hasRow, indexOfRow,
  lastRow, packageOf, resolveRecents, resolveTarget, rowKey, stepControl, stepRow, targetLabel,
  targetsOf, type ResolvedRecent, type ScriptPair, type Target,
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

/** A monorepo and a single-package repository. */
const MONOREPO = repo('platform', [pkg('', ['build']), pkg('apps/web', ['dev', 'test'])])
const SINGLE = repo('plain', [pkg('', ['start', 'lint'])])
const REPOS = [MONOREPO, SINGLE]

/** Script pairs of one package. */
function pairs(packageEntry: PackageEntry): ScriptPair[] {
  return packageEntry.scripts.map(script => ({ pkg: packageEntry, script }))
}

/** A resolved recent command. */
function recentOf(repoRelPath: string, packageRelPath: string, script: string, at: number): ResolvedRecent {
  const owner = REPOS.find(candidate => candidate.relPath === repoRelPath)
  const owner_pkg = owner?.packages.find(candidate => candidate.relPath === packageRelPath)
  const found = owner_pkg?.scripts.find(candidate => candidate.name === script)
  assert.ok(owner !== undefined && owner_pkg !== undefined && found !== undefined)
  return { repoRelPath, repoName: owner.name, pkg: owner_pkg, script: found, at }
}

/** Row keys of a chain, for readable assertions. */
function keys(chain: ReturnType<typeof buildRowChain>): string[] {
  return chain.map(rowKey)
}

/** The toolbar rows that now lead every chain. */
const CONTROLS = [
  'control\u0000workspace',
  'control\u0000repo',
  'control\u0000search',
]

describe('targets', () => {
  test('every package of every repository becomes one target, root package first', () => {
    assert.deepEqual(targetsOf(REPOS), [
      { repoRelPath: 'platform', packageRelPath: '' },
      { repoRelPath: 'platform', packageRelPath: 'apps/web' },
      { repoRelPath: 'plain', packageRelPath: '' },
    ])
  })

  test('a root package is labelled by its repository, a sub-package by its path', () => {
    assert.equal(targetLabel({ repoRelPath: 'platform', packageRelPath: '' }, REPOS), 'platform')
    assert.equal(targetLabel({ repoRelPath: 'platform', packageRelPath: 'apps/web' }, REPOS), 'platform › apps/web')
  })

  test('a remembered target that still exists is kept', () => {
    const remembered: Target = { repoRelPath: 'platform', packageRelPath: 'apps/web' }
    assert.deepEqual(resolveTarget(remembered, REPOS), remembered)
  })

  test('a stale target falls back to the first one', () => {
    const stale: Target = { repoRelPath: 'gone', packageRelPath: '' }
    assert.deepEqual(resolveTarget(stale, REPOS), { repoRelPath: 'platform', packageRelPath: '' })
    assert.deepEqual(resolveTarget(null, REPOS), { repoRelPath: 'platform', packageRelPath: '' })
  })

  test('an empty scan resolves to nothing', () => {
    assert.equal(resolveTarget(null, []), null)
    assert.equal(packageOf({ repoRelPath: 'x', packageRelPath: '' }, []), null)
  })
})

describe('formatAgo', () => {
  const now = 1_700_000_000_000

  test('under a minute reads as now', () => {
    assert.deepEqual(formatAgo(now - 59_000, now), { unit: 'now', value: 0 })
    assert.deepEqual(formatAgo(now, now), { unit: 'now', value: 0 })
  })

  test('minutes, hours and days use the largest whole unit', () => {
    assert.deepEqual(formatAgo(now - 60_000, now), { unit: 'minute', value: 1 })
    assert.deepEqual(formatAgo(now - 59 * 60_000, now), { unit: 'minute', value: 59 })
    assert.deepEqual(formatAgo(now - 60 * 60_000, now), { unit: 'hour', value: 1 })
    assert.deepEqual(formatAgo(now - 23 * 3_600_000, now), { unit: 'hour', value: 23 })
    assert.deepEqual(formatAgo(now - 24 * 3_600_000, now), { unit: 'day', value: 1 })
  })

  test('a future instant never reads as negative', () => {
    assert.deepEqual(formatAgo(now + 5_000, now), { unit: 'now', value: 0 })
  })
})

describe('buildRowChain', () => {
  const target: Target = { repoRelPath: 'platform', packageRelPath: 'apps/web' }
  const scripts = pairs(MONOREPO.packages[1] as PackageEntry)
  const recents = [
    recentOf('platform', 'apps/web', 'dev', 3),
    recentOf('plain', '', 'lint', 2),
  ]

  test('an open Recent group leads the chain, then the target scripts', () => {
    const chain = buildRowChain({ scripts, recents, recentsCollapsed: false, target })
    assert.deepEqual(keys(chain), [
      ...CONTROLS,
      'recentGroup',
      'recent\u0000platform\u0000apps/web\u0000dev',
      'recent\u0000plain\u0000\u0000lint',
      'script\u0000platform\u0000apps/web\u0000dev',
      'script\u0000platform\u0000apps/web\u0000test',
    ])
  })

  test('a collapsed Recent group keeps its header and drops its rows', () => {
    const chain = buildRowChain({ scripts, recents, recentsCollapsed: true, target })
    assert.deepEqual(keys(chain), [
      ...CONTROLS,
      'recentGroup',
      'script\u0000platform\u0000apps/web\u0000dev',
      'script\u0000platform\u0000apps/web\u0000test',
    ])
  })

  test('without recent commands there is no group header', () => {
    const chain = buildRowChain({ scripts, recents: [], recentsCollapsed: false, target })
    assert.deepEqual(keys(chain), [
      ...CONTROLS,
      'script\u0000platform\u0000apps/web\u0000dev',
      'script\u0000platform\u0000apps/web\u0000test',
    ])
  })

  test('searching keeps both groups: the filtered recents stay visible', () => {
    const filtered = filterRecents(recents, 'dev')
    const chain = buildRowChain({
      scripts: filterScripts(scripts, 'dev'),
      recents: filtered,
      // The panel passes `collapsed && !searching`, so a search always opens the
      // group even when the user had collapsed it.
      recentsCollapsed: false,
      target,
    })
    assert.equal(hasRow(chain, 'recent\u0000platform\u0000apps/web\u0000dev'), true)
    assert.equal(hasRow(chain, 'script\u0000platform\u0000apps/web\u0000dev'), true)
  })

  test('a null target yields only the recent rows', () => {
    const chain = buildRowChain({ scripts: [], recents, recentsCollapsed: false, target: null })
    assert.deepEqual(keys(chain), [
      ...CONTROLS,
      'recentGroup',
      'recent\u0000platform\u0000apps/web\u0000dev',
      'recent\u0000plain\u0000\u0000lint',
    ])
  })
})

describe('movement', () => {
  const target: Target = { repoRelPath: 'platform', packageRelPath: 'apps/web' }
  const chain = buildRowChain({
    scripts: pairs(MONOREPO.packages[1] as PackageEntry),
    recents: [recentOf('plain', '', 'lint', 1)],
    recentsCollapsed: false,
    target,
  })

  test('the toolbar controls lead the chain and step into the list', () => {
    assert.equal(rowKey(stepRow(chain, 'control\u0000workspace', 1) as never), 'control\u0000repo')
    assert.equal(rowKey(stepRow(chain, 'control\u0000repo', 1) as never), 'control\u0000search')
    assert.equal(rowKey(stepRow(chain, 'control\u0000search', 1) as never), 'recentGroup')
    assert.equal(rowKey(stepRow(chain, 'recentGroup', -1) as never), 'control\u0000search')
  })

  test('steps forward and backward across the group boundary', () => {
    assert.equal(rowKey(stepRow(chain, 'recentGroup', 1) as never), 'recent\u0000plain\u0000\u0000lint')
    assert.equal(rowKey(stepRow(chain, 'recent\u0000plain\u0000\u0000lint', 1) as never),
      'script\u0000platform\u0000apps/web\u0000dev')
    assert.equal(rowKey(stepRow(chain, 'script\u0000platform\u0000apps/web\u0000dev', -1) as never),
      'recent\u0000plain\u0000\u0000lint')
  })

  test('does not wrap at either end', () => {
    assert.equal(stepRow(chain, rowKey(firstRow(chain) as never), -1), null)
    assert.equal(stepRow(chain, rowKey(lastRow(chain) as never), 1), null)
  })

  test('an unknown key has no neighbour', () => {
    assert.equal(indexOfRow(chain, 'script\u0000ghost\u0000\u0000x'), -1)
    assert.equal(stepRow(chain, 'script\u0000ghost\u0000\u0000x', 1), null)
  })

  test('an empty list still carries the toolbar rows', () => {
    const empty = buildRowChain({ scripts: [], recents: [], recentsCollapsed: false, target: null })
    assert.deepEqual(keys(empty), CONTROLS)
    assert.equal(rowKey(firstRow(empty) as never), 'control\u0000workspace')
    assert.equal(rowKey(lastRow(empty) as never), 'control\u0000search')
    // Nothing below the toolbar to step into.
    assert.equal(stepRow(empty, 'control\u0000search', 1), null)
  })
})

describe('stepControl', () => {
  test('moves sideways through the toolbar and stops at both ends', () => {
    assert.equal(stepControl('workspace', 1), 'repo')
    assert.equal(stepControl('repo', 1), 'search')
    assert.equal(stepControl('search', 1), null)
    assert.equal(stepControl('search', -1), 'repo')
    assert.equal(stepControl('workspace', -1), null)
  })
})

describe('resolveRecents', () => {
  test('drops commands whose repository, package or script no longer exists', () => {
    const resolved = resolveRecents([
      { repoRelPath: 'platform', packageRelPath: 'apps/web', script: 'dev', at: 5 },
      { repoRelPath: 'platform', packageRelPath: 'apps/gone', script: 'dev', at: 4 },
      { repoRelPath: 'platform', packageRelPath: 'apps/web', script: 'absent', at: 3 },
      { repoRelPath: 'ghost', packageRelPath: '', script: 'dev', at: 2 },
      { repoRelPath: 'plain', packageRelPath: '', script: 'lint', at: 1 },
    ], REPOS)
    assert.deepEqual(resolved.map(entry => [entry.repoRelPath, entry.script.name]), [
      ['platform', 'dev'],
      ['plain', 'lint'],
    ])
  })

  test('de-duplicates one target and honours the limit', () => {
    const entries = [
      { repoRelPath: 'platform', packageRelPath: 'apps/web', script: 'dev', at: 9 },
      { repoRelPath: 'platform', packageRelPath: 'apps/web', script: 'dev', at: 8 },
      { repoRelPath: 'plain', packageRelPath: '', script: 'lint', at: 7 },
    ]
    assert.equal(resolveRecents(entries, REPOS).length, 2)
    assert.equal(resolveRecents(entries, REPOS, 1).length, 1)
  })
})

describe('filtering', () => {
  const scripts = pairs(MONOREPO.packages[1] as PackageEntry)
  const recents = [recentOf('platform', 'apps/web', 'dev', 1), recentOf('plain', '', 'lint', 2)]

  test('a blank query keeps everything', () => {
    assert.equal(filterScripts(scripts, '  ').length, 2)
    assert.equal(filterRecents(recents, '').length, 2)
  })

  test('script name and command both match', () => {
    assert.deepEqual(filterScripts(scripts, 'dev').map(pair => pair.script.name), ['dev'])
    assert.deepEqual(filterScripts(scripts, 'run test').map(pair => pair.script.name), ['test'])
  })

  test('recent commands also match on repository name', () => {
    assert.deepEqual(filterRecents(recents, 'plain').map(entry => entry.script.name), ['lint'])
    assert.deepEqual(filterRecents(recents, 'run dev').map(entry => entry.script.name), ['dev'])
    assert.deepEqual(filterRecents(recents, 'nothing'), [])
  })
})
