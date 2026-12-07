/**
 * Build the two artifacts a bundle ships:
 *
 * - `lib/index.js` — the Host half, ESM for Node, with Harness packages left
 *   external because the installation provides them.
 * - `lib/client.js` — the browser half, one CommonJS module wrapped in the
 *   loader call the Harness page expects. React is external and comes from the
 *   browser module table; no second copy is bundled.
 */
import { build } from 'esbuild'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const packageName = manifest.name
const version = manifest.version

/** Constants both halves bake in so runtime code has no path literals. */
const define = {
  __ROUTE_PREFIX__: JSON.stringify(`/api/plugins/${packageName}`),
  __PKG_VERSION__: JSON.stringify(version),
  __PKG_NAME__: JSON.stringify(packageName),
}

const outDir = path.join(root, 'lib')
await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })

await build({
  entryPoints: [path.join(root, 'src/index.ts')],
  outfile: path.join(outDir, 'index.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  sourcemap: false,
  legalComments: 'none',
  external: ['@deepseek-ai/*', 'react', 'react-dom'],
  define,
  banner: { js: `/** ${packageName} ${version} — Host half. */` },
})

const client = await build({
  entryPoints: [path.join(root, 'src/client.ts')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: ['chrome120', 'safari17'],
  jsx: 'transform',
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
  sourcemap: false,
  legalComments: 'none',
  external: ['react', 'react-dom'],
  define,
  logLevel: 'warning',
})

const clientCode = client.outputFiles?.[0]?.text
if (clientCode === undefined) throw new Error('client bundle produced no output')
if (clientCode.includes('__ModuleLoader__')) throw new Error('client bundle must not nest a loader call')

const wrapped = `/** ${packageName} ${version} — browser half. */
window.__ModuleLoader__.load({
  id: ${JSON.stringify(packageName)},
  factory(require) {
    var module = { exports: {} };
    var exports = module.exports;
${clientCode}
    return module.exports;
  },
});
`
await writeFile(path.join(outDir, 'client.js'), wrapped, 'utf8')

console.log(`built lib/index.js and lib/client.js for ${packageName}@${version}`)