/**
 * Copy and style consistency.
 *
 * A missing dictionary key renders as its own raw key, and a missing CSS class
 * renders as an unstyled element; both are easy to introduce and invisible in
 * review, so they are asserted here against the source that uses them.
 */
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { EN, NS, ZH } from '../src/client/locale.ts'
import { STYLES } from '../src/client/styles.ts'
import type { RouteErrorCode } from '../src/protocol.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Every source file under one directory, recursively. */
async function sources(directory: string): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) found.push(...await sources(target))
    else if (/\.(ts|tsx)$/u.test(entry.name)) found.push(target)
  }
  return found
}

/** Parameter names a template uses. */
function parameters(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/gu)].map(match => match[1] ?? '').sort()
}

describe('copy', () => {
  test('both dictionaries carry the same keys', () => {
    assert.deepEqual(Object.keys(EN).sort(), Object.keys(ZH).sort())
  })

  test('every template uses the same parameters in both languages', () => {
    for (const [key, english] of Object.entries(EN)) {
      const chinese = ZH[key] ?? ''
      assert.deepEqual(parameters(chinese), parameters(english), `parameters differ for "${key}"`)
    }
  })

  test('every literal key used by the UI exists in both dictionaries', async () => {
    const files = [...await sources(path.join(root, 'src/client')), path.join(root, 'src/client.ts')]
    const used = new Set<string>()
    for (const file of files) {
      const text = await readFile(file, 'utf8')
      for (const match of text.matchAll(/\bt\(\s*'([^']+)'/gu)) used.add(match[1] ?? '')
      for (const match of text.matchAll(/\btranslate\(\s*'([^']+)'/gu)) used.add(match[1] ?? '')
    }
    assert.ok(used.size > 20, 'the scan found the UI copy')
    for (const key of used) {
      assert.ok(key in EN, `missing EN key "${key}"`)
      assert.ok(key in ZH, `missing ZH key "${key}"`)
    }
  })

  test('every route error code has an explanation', () => {
    const codes: RouteErrorCode[] = [
      'bad-request', 'workspace-not-allowed', 'invalid-package-dir', 'script-not-found',
      'too-many-runs', 'run-not-found', 'scan-failed', 'spawn-failed',
    ]
    for (const code of codes) {
      assert.ok(`error.${code}` in EN, `missing error.${code}`)
      assert.ok(`error.${code}` in ZH, `missing error.${code}`)
    }
    assert.ok('error.network' in EN)
  })

  test('every run status has a label', () => {
    for (const status of ['running', 'success', 'failed', 'stopped']) {
      assert.ok(`status.${status}` in EN)
      assert.ok(`status.${status}` in ZH)
    }
  })

  test('the namespace is stable', () => {
    assert.equal(NS, 'runScripts')
  })
})

describe('styles', () => {
  test('every class the components use is defined', async () => {
    const files = await sources(path.join(root, 'src/client'))
    const used = new Set<string>()
    for (const file of files) {
      const text = await readFile(file, 'utf8')
      for (const match of text.matchAll(/drs-[a-z0-9-]+/gu)) {
        // A trailing hyphen is a template prefix such as `drs-repo-${id}`, not a class.
        if (match[0].endsWith('-')) continue
        used.add(match[0])
      }
    }
    const defined = new Set([...STYLES.matchAll(/\.(drs-[a-z0-9-]+)/gu)].map(match => match[1] ?? ''))
    assert.ok(used.size > 20, 'the scan found the component classes')
    for (const name of used) assert.ok(defined.has(name), `class "${name}" is used but not styled`)
    for (const name of defined) assert.ok(used.has(name), `class "${name}" is styled but never used`)
  })

  test('no literal colours: every colour comes from a theme token', () => {
    const declarations = STYLES.match(/(?:color|background|border-color|box-shadow):[^;]+;/gu) ?? []
    for (const declaration of declarations) {
      const literal = declaration.match(/#[0-9a-f]{3,8}\b/iu)
      assert.equal(literal, null, `literal colour in "${declaration.trim()}"`)
    }
    assert.ok(STYLES.includes('--dsw-alias-bg-base'))
    assert.ok(STYLES.includes('--dsw-focus-ring-color'))
  })
})