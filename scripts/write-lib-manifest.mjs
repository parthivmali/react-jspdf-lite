// Post-build step for dist-lib/: enforces the zero-dependency and CSP rules on the compiled output,
// writes the published package.json, and copies LICENSE + README (with links made absolute).
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const dist = path.join(root, 'dist-lib')
const VERSION = process.env.JSPDF_LITE_VERSION ?? '0.1.2'
const REPO = 'https://github.com/parthivmali/react-jspdf-lite'
const DEMO_URL = 'https://unpkg.com/jspdf-lite/demo/index.html'

/** Public subpath → entry file (without extension) under dist-lib/entries. */
const ENTRIES = {
  '.': 'index',
  './compress': 'compress',
  './browser': 'browser',
  './node': 'node',
  './compat': 'compat',
}

const errors = []
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? walk(p) : [p]
})

// 1. Every import in shipped JS is relative, except node:* inside platform/node (R1, R8).
// 2. No eval / new Function (R7, CSP-safe).
const importRe = /(?:^|[\s;])(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^import\s+['"]([^'"]+)['"]/gm
for (const file of walk(dist).filter((f) => f.endsWith('.js'))) {
  const rel = path.relative(dist, file).replaceAll('\\', '/')
  const src = fs.readFileSync(file, 'utf8')
  for (const m of src.matchAll(importRe)) {
    const spec = m[1] ?? m[2] ?? m[3]
    if (spec.startsWith('./') || spec.startsWith('../')) {
      if (!spec.endsWith('.js')) errors.push(`${rel}: relative import without .js extension: ${spec}`)
      if (!fs.existsSync(path.resolve(path.dirname(file), spec))) errors.push(`${rel}: import target missing: ${spec}`)
      continue
    }
    if (spec.startsWith('node:') && rel.startsWith('platform/node/')) continue
    errors.push(`${rel}: non-relative import "${spec}" (zero runtime dependencies)`)
  }
  if (/\beval\s*\(|new\s+Function\s*\(|\bFunction\s*\(\s*['"`]/.test(src)) errors.push(`${rel}: eval/new Function is not allowed (CSP)`)
}

// 3. Every export target and its declaration file exist.
const exportsMap = {}
for (const [sub, entry] of Object.entries(ENTRIES)) {
  const js = `./entries/${entry}.js`
  const dts = `./types/entries/${entry}.d.ts`
  for (const f of [js, dts]) if (!fs.existsSync(path.join(dist, f))) errors.push(`export ${sub}: missing ${f}`)
  exportsMap[sub] = { types: dts, default: js }
}
exportsMap['./package.json'] = './package.json'

if (errors.length) {
  console.error('write-lib-manifest: build output violates library rules:\n  ' + errors.join('\n  '))
  process.exit(1)
}

const manifest = {
  name: 'jspdf-lite',
  version: VERSION,
  description: 'Lightweight, zero-dependency, tree-shakeable PDF generator for browsers and Node — a jsPDF + jsPDF-AutoTable alternative with TypeScript types.',
  keywords: [
    'pdf', 'pdf-generation', 'generate-pdf', 'create-pdf', 'pdf-writer', 'jspdf', 'jspdf-alternative',
    'jspdf-autotable', 'autotable', 'pdf-table', 'table', 'export-pdf', 'html-to-pdf', 'report', 'invoice',
    'zero-dependency', 'tree-shakeable', 'lightweight', 'typescript', 'esm', 'browser', 'nodejs',
  ],
  author: 'Parthiv Mali',
  // npm shows these as the Homepage (live demo, served from the tarball by unpkg.com), Repository and Issues links.
  homepage: DEMO_URL,
  repository: { type: 'git', url: `git+${REPO}.git` },
  bugs: { url: `${REPO}/issues` },
  license: 'MIT',
  type: 'module',
  sideEffects: false,
  engines: { node: '>=20.19' },
  dependencies: {},
  files: ['**/*.js', 'types/**/*.d.ts', 'demo/index.html'],
  exports: exportsMap,
  types: './types/entries/index.d.ts',
}
fs.writeFileSync(path.join(dist, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(dist, 'LICENSE'))
fs.mkdirSync(path.join(dist, 'demo'), { recursive: true })
fs.copyFileSync(path.join(root, 'demo', 'index.html'), path.join(dist, 'demo', 'index.html'))

// README: relative links cannot be resolved on the npm page, so they become absolute GitHub links.
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8')
  .replace(/\]\((?!https?:|#|mailto:)([^)]+)\)/g, (_, p) => `](${REPO}/blob/main/${p.replace(/^\.\//, '')})`)
fs.writeFileSync(path.join(dist, 'README.md'), readme)

const files = walk(dist)
console.log(`write-lib-manifest: ${manifest.name}@${VERSION} — ${files.length} files, ${Object.keys(ENTRIES).length} entry points, 0 dependencies`)
