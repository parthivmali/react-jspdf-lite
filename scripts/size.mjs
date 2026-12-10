// Size gate: bundles each typical import scenario from the built package (dist-lib/) and fails when a
// scenario exceeds its gzip budget. Budgets are only raised with a CHANGELOG entry explaining why.
// Writes docs/measurements/size.json.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { build } from 'esbuild'

const root = path.resolve(import.meta.dirname, '..')
const lib = path.join(root, 'dist-lib', 'entries').replaceAll('\\', '/')
if (!fs.existsSync(lib)) {
  console.error('size: dist-lib/ not found — run `npm run build:lib` first')
  process.exit(1)
}

/** Budgets in KB gzip (-9). Plan targets: text ≤ 8, text + table ≤ 18, + images ≤ 22, compat ≤ 35 (measured 19.73 for the M1 compat class; tables, images and fonts will use the rest). */
const scenarios = [
  {
    name: 'text only ("Hello")',
    budget: 8,
    code: `import { createPdf, text, toBytes } from '${lib}/index.js'
      export const run = () => { const d = createPdf(); text(d, 'Hello', 10, 10); return toBytes(d) }`,
  },
  {
    name: 'text + shapes + colours',
    budget: 9,
    code: `import { createPdf, text, rect, line, circle, roundedRect, setFillColor, setDrawColor, setFont, toBytes } from '${lib}/index.js'
      export const run = () => { const d = createPdf(); setFont(d, 'times', 'bold'); setFillColor(d, '#eee'); setDrawColor(d, [0, 0, 255])
        rect(d, 1, 1, 5, 5, 'F'); line(d, 0, 0, 1, 1); circle(d, 5, 5, 2); roundedRect(d, 1, 1, 9, 9, 2, 2)
        text(d, 'Hello', 10, 10, { align: 'right', maxWidth: 50 }); return toBytes(d) }`,
  },
  {
    name: 'text + compression',
    budget: 11,
    code: `import { createPdf, text, toBytes } from '${lib}/index.js'
      import { deflate } from '${lib}/compress.js'
      export const run = () => { const d = createPdf({ compress: deflate }); text(d, 'Hello', 10, 10); return toBytes(d) }`,
  },
  {
    name: 'whole main entry',
    budget: 11,
    code: `export * from '${lib}/index.js'`,
  },
  {
    name: 'compress only',
    budget: 3,
    code: `export { deflate } from '${lib}/compress.js'`,
  },
  {
    name: 'compat (jsPDF class)',
    budget: 21,
    code: `import { jsPDF } from '${lib}/compat.js'
      export const run = () => { const d = new jsPDF(); d.setFontSize(12).text('Hello', 10, 10, { align: 'right' }).rect(5, 5, 20, 20, 'FD'); return d.output('arraybuffer') }`,
  },
  {
    name: 'browser save helpers',
    budget: 3,
    code: `export * from '${lib}/browser.js'`,
  },
]

const kb = (n) => Math.round((n / 1024) * 100) / 100
const results = []
let failed = false
for (const s of scenarios) {
  const r = await build({
    stdin: { contents: s.code, resolveDir: root, loader: 'js' },
    bundle: true, write: false, minify: true, format: 'esm', platform: 'browser', target: 'es2022',
    define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error',
  })
  const bytes = r.outputFiles[0].contents
  const gz = zlib.gzipSync(bytes, { level: 9 }).length
  const br = zlib.brotliCompressSync(bytes, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length
  const ok = gz / 1024 <= s.budget
  failed ||= !ok
  results.push({ scenario: s.name, minKB: kb(bytes.length), gzipKB: kb(gz), brotliKB: kb(br), budgetKB: s.budget, ok })
}

console.log('\nScenario                     min KB   gzip KB  brotli KB  budget')
for (const r of results) {
  console.log(`${r.ok ? '✓' : '✗'} ${r.scenario.padEnd(26)} ${String(r.minKB).padStart(7)} ${String(r.gzipKB).padStart(9)} ${String(r.brotliKB).padStart(10)}  ≤ ${r.budgetKB}`)
}
const out = path.join(root, 'docs', 'measurements', 'size.json')
fs.mkdirSync(path.dirname(out), { recursive: true })
const esbuildVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'esbuild', 'package.json'), 'utf8')).version
fs.writeFileSync(out, JSON.stringify({ date: new Date().toISOString().slice(0, 10), node: process.version, esbuild: esbuildVersion, settings: 'esbuild --bundle --minify --format=esm --platform=browser --target=es2022; gzip -9; brotli 11', results }, null, 2) + '\n')
if (failed) {
  console.error('\nsize: budget exceeded')
  process.exit(1)
}
