/**
 * Browser-local preferences.
 *
 * The module reads `window.localStorage` on every call, so the tests install one
 * minimal fake before importing it; nothing here touches the Host.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'

/** A minimal localStorage stand-in. */
class MemoryStorage {
  private readonly entries = new Map<string, string>()

  getItem(key: string): string | null {
    return this.entries.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.entries.set(key, value)
  }

  removeItem(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }
}

const storage = new MemoryStorage()

/** Install the fake before the module under test is loaded. */
const prefs = await import('../src/client/prefs.ts').finally(() => {})

describe('prefs', () => {
  before(() => {
    ;(globalThis as unknown as { window: unknown }).window = { localStorage: storage }
  })

  after(() => {
    delete (globalThis as unknown as { window?: unknown }).window
  })

  beforeEach(() => {
    storage.clear()
  })

  test('remembers the last workspace across calls', () => {
    assert.equal(prefs.lastWorkspace(), null)
    prefs.setLastWorkspace('/w/alpha')
    assert.equal(prefs.lastWorkspace(), '/w/alpha')
    prefs.setLastWorkspace('/w/beta')
    assert.equal(prefs.lastWorkspace(), '/w/beta')
  })

  test('hides and restores repositories for one workspace only', () => {
    assert.deepEqual(prefs.hiddenRepos('/w/alpha'), [])
    prefs.setHiddenRepos('/w/alpha', ['one', 'two'])
    assert.deepEqual(prefs.hiddenRepos('/w/alpha'), ['one', 'two'])
    assert.deepEqual(prefs.hiddenRepos('/w/beta'), [])
    prefs.setHiddenRepos('/w/alpha', [])
    assert.deepEqual(prefs.hiddenRepos('/w/alpha'), [])
  })

  test('records recent commands newest first and de-duplicates the target', () => {
    prefs.pushRecentRun('/w/alpha', { repoRelPath: 'one', packageRelPath: '', script: 'dev' })
    prefs.pushRecentRun('/w/alpha', { repoRelPath: 'two', packageRelPath: 'apps/web', script: 'build' })
    prefs.pushRecentRun('/w/alpha', { repoRelPath: 'one', packageRelPath: '', script: 'dev' })

    const recent = prefs.recentRuns('/w/alpha')
    assert.deepEqual(recent.map(entry => [entry.repoRelPath, entry.script]), [['one', 'dev'], ['two', 'build']])
    assert.equal(recent.length, 2)
  })

  test('removes exactly one recent command and leaves the rest', () => {
    prefs.pushRecentRun('/w/alpha', { repoRelPath: 'one', packageRelPath: '', script: 'dev' })
    prefs.pushRecentRun('/w/alpha', { repoRelPath: 'one', packageRelPath: '', script: 'build' })
    prefs.pushRecentRun('/w/beta', { repoRelPath: 'one', packageRelPath: '', script: 'dev' })

    prefs.removeRecentRun('/w/alpha', { repoRelPath: 'one', packageRelPath: '', script: 'dev' })

    assert.deepEqual(prefs.recentRuns('/w/alpha').map(entry => entry.script), ['build'])
    // Another workspace keeps its own identical-looking entry.
    assert.deepEqual(prefs.recentRuns('/w/beta').map(entry => entry.script), ['dev'])
  })

  test('removing an unknown recent command changes nothing', () => {
    prefs.pushRecentRun('/w/alpha', { repoRelPath: 'one', packageRelPath: '', script: 'dev' })
    prefs.removeRecentRun('/w/alpha', { repoRelPath: 'one', packageRelPath: '', script: 'absent' })
    assert.equal(prefs.recentRuns('/w/alpha').length, 1)
  })

  test('remembers the card minimised flag', () => {
    assert.equal(prefs.cardMinimized(), false)
    prefs.setCardMinimized(true)
    assert.equal(prefs.cardMinimized(), true)
  })
})