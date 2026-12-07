#!/usr/bin/env node
/**
 * Package gate: assert everything a DSH bundle and a plugin directory need
 * before this package is published or listed. Runs after `npm run build`, so it
 * can inspect the actual artifacts that would ship.
 */
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const passes = []

/**
 * Record one assertion.
 * @param {boolean} condition - assertion result.
 * @param {string} label - what was checked.
 * @param {string} [detail] - why it failed.
 */
function check(condition, label, detail) {
  if (condition) {
    passes.push(label)
    return
  }
  failures.push(detail === undefined ? label : `${label} — ${detail}`)
}

/** Read a UTF-8 file, or `null` when it is absent. */
async function readOptional(relative) {
  try {
    return await readFile(path.join(root, relative), 'utf8')
  } catch {
    return null
  }
}

/** Size in bytes, or `-1` when the path is absent. */
async function sizeOf(relative) {
  try {
    return (await stat(path.join(root, relative))).size
  } catch {
    return -1
  }
}

const manifestText = await readOptional('package.json')
check(manifestText !== null, 'package.json exists')
if (manifestText === null) {
  console.error('verify-package: package.json is missing')
  process.exit(1)
}
const manifest = JSON.parse(manifestText)

// ---- bundle manifest -------------------------------------------------------
check(typeof manifest.name === 'string' && manifest.name.length > 0, 'package name is set')
check(/^\d+\.\d+\.\d+(?:-[\w.]+)?$/u.test(manifest.version ?? ''), 'version is semver', manifest.version)
check(manifest.type === 'module', 'package is ESM')
check(manifest.publishConfig?.access === 'public', 'publishConfig.access is public')
check(Array.isArray(manifest.keywords) && manifest.keywords.includes('dsh-plugin'), 'keywords include dsh-plugin')
check(typeof manifest.engines?.node === 'string', 'engines.node is declared')
check(typeof manifest.engines?.dsh === 'string', 'engines.dsh is declared')

const dsh = manifest.dsh ?? {}
check(dsh.manifestVersion === 1, 'dsh.manifestVersion is 1', String(dsh.manifestVersion))
const patchPath = dsh.bundle?.patch
check(typeof patchPath === 'string' && patchPath.length > 0, 'dsh.bundle.patch is declared')
check(dsh.client?.platform === 'web', 'dsh.client.platform is web')

const patch = typeof patchPath === 'string' ? await readOptional(patchPath.replace(/^\.\//u, '')) : null
check(patch !== null, `patch file exists (${String(patchPath)})`)
if (patch !== null) {
  check(patch.includes(`name: ${manifest.name}`) || patch.includes(`name: '${manifest.name}'`) || patch.includes(`name: "${manifest.name}"`),
    'patch mounts this package name')
  check(/^- insert:/mu.test(patch), 'patch uses the insert dialect')
}

// ---- artifacts -------------------------------------------------------------
const host = await readOptional('lib/index.js')
const client = await readOptional('lib/client.js')
check(host !== null, 'lib/index.js is built')
check(client !== null, 'lib/client.js is built')
if (client !== null) {
  check(client.includes('window.__ModuleLoader__.load'), 'client bundle registers through the loader')
  check(client.includes(JSON.stringify(manifest.name)), 'client bundle id equals the package name')
  check(!/\bimport\s+[^('"]/u.test(client.split('\n').slice(-5).join('\n')), 'client bundle has no trailing ESM import')
}
if (host !== null) {
  check(host.includes('workspaceRegistry'), 'host half declares the workspace dependency')
  check(host.length > 1000, 'host bundle is not empty')
}

// ---- display metadata ------------------------------------------------------
for (const [locale, file] of [['en', 'locale/en.json'], ['zh', 'locale/zh.json']]) {
  const text = await readOptional(file)
  check(text !== null, `${file} exists`)
  if (text === null) continue
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    check(false, `${file} is valid JSON`, String(error))
    continue
  }
  const meta = parsed?.meta ?? {}
  check(typeof meta.title === 'string' && meta.title.length > 0, `${locale}: meta.title is set`)
  check(typeof meta.description === 'string' && meta.description.length > 40, `${locale}: meta.description explains the feature`)
  if (typeof meta.detail === 'string') {
    const detail = await readOptional(meta.detail.replace(/^\.\//u, ''))
    check(detail !== null, `${locale}: detail document exists (${meta.detail})`)
    if (detail !== null) {
      const images = detail.split('\n').filter(line => /^!\[[^\]]*\]\([^)]+\)\s*$/u.test(line.trim()))
      check(images.length === 1, `${locale}: detail document holds exactly one image`)
      const target = images[0]?.match(/\(([^)]+)\)/u)?.[1]
      if (target !== undefined && !/^[a-z]+:/iu.test(target)) {
        const image = await readOptional(path.posix.join(path.posix.dirname(meta.detail), target))
        check(image !== null, `${locale}: detail image exists (${target})`)
      }
    }
  }
}

// ---- icon ------------------------------------------------------------------
const iconPath = typeof manifest.icon === 'string' ? manifest.icon.replace(/^\.\//u, '') : null
check(iconPath !== null, 'icon is declared in package.json')
if (iconPath !== null) {
  const iconSize = await sizeOf(iconPath)
  check(iconSize > 0, `icon file exists (${iconPath})`)
  check(iconSize > 0 && iconSize <= 256 * 1024, 'icon is at most 256 KiB', `${iconSize} bytes`)
  check(/\.(svg|png|jpe?g|webp)$/iu.test(iconPath), 'icon has an accepted extension')
  const icon = await readOptional(iconPath)
  if (iconPath.endsWith('.svg')) {
    check(icon !== null && icon.includes('<svg'), 'icon is a real SVG document')
    check(icon === null || !/<script|onload=|onclick=/iu.test(icon), 'icon carries no script')
  }
}

// ---- published files -------------------------------------------------------
const files = Array.isArray(manifest.files) ? manifest.files : []
check(files.length > 0, 'files allowlist is declared')
for (const required of ['lib/index.js', 'lib/client.js', 'locale/*.json', 'icon.svg', 'cordis.patch.yml']) {
  check(files.some(entry => entry === required || required.startsWith(entry.replace(/\*.*$/u, ''))),
    `files covers ${required}`)
}
check(files.includes('docs'), 'files covers the detail documents')

// ---- no credentials --------------------------------------------------------
const secretPatterns = [
  /npm_[A-Za-z0-9]{36}/u,
  /ghp_[A-Za-z0-9]{36}/u,
  /github_pat_[A-Za-z0-9_]{20,}/u,
]
const scanned = ['package.json', 'cordis.patch.yml', 'README.md', 'README.zh.md', 'build.mjs']
for (const file of scanned) {
  const text = await readOptional(file)
  if (text === null) continue
  for (const pattern of secretPatterns) {
    check(!pattern.test(text), `${file} contains no credential`)
  }
}

// ---- report ----------------------------------------------------------------
console.log(`verify-package: ${passes.length} passed, ${failures.length} failed`)
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`)
  process.exit(1)
}
for (const label of passes) console.log(`  ✓ ${label}`)