// Bundle-size comparison: jspdf-lite (built dist-lib/) vs jspdf (+ autotable) and alternatives, same
// scenario, same esbuild settings. Writes docs/measurements/compare-size.json and docs/COMPARISON.md.
// Run `npm run compare` (installs the other packages into .compare/ first).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { build } from 'esbuild'

const root = path.resolve(import.meta.dirname, '..', '..')
const cmp = path.join(root, '.compare')
const lib = path.join(root, 'dist-lib', 'entries').replaceAll('\\', '/')
for (const p of [path.join(cmp, 'node_modules', 'jspdf'), lib]) {
  if (!fs.existsSync(p)) {
    console.error(`missing ${p} — run \`npm run compare\``)
    process.exit(1)
  }
}
const version = (name) => JSON.parse(fs.readFileSync(path.join(cmp, 'node_modules', name, 'package.json'), 'utf8')).version

const scenarios = {
  'Text only ("Hello")': {
    'jspdf-lite': `import { createPdf, text, toBytes } from '${lib}/index.js'
      export const run = () => { const d = createPdf(); text(d, 'Hello', 10, 10); return toBytes(d) }`,
    jspdf: `import { jsPDF } from 'jspdf'
      export const run = () => { const d = new jsPDF(); d.text('Hello', 10, 10); return d.output('arraybuffer') }`,
    'pdf-lib': `import { PDFDocument, StandardFonts } from 'pdf-lib'
      export const run = async () => { const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica); d.addPage().drawText('Hello', { x: 10, y: 10, font: f }); return d.save() }`,
    tinypdf: `import { pdf } from 'tinypdf'
      export const run = () => pdf()`,
  },
  'Text + shapes + compression': {
    'jspdf-lite': `import { createPdf, text, rect, circle, setFillColor, toBytes } from '${lib}/index.js'
      import { deflate } from '${lib}/compress.js'
      export const run = () => { const d = createPdf({ compress: deflate }); setFillColor(d, '#eeeeee'); rect(d, 10, 10, 50, 20, 'F'); circle(d, 40, 40, 5); text(d, 'Hello', 10, 10); return toBytes(d) }`,
    jspdf: `import { jsPDF } from 'jspdf'
      export const run = () => { const d = new jsPDF({ compress: true }); d.setFillColor('#eeeeee'); d.rect(10, 10, 50, 20, 'F'); d.circle(40, 40, 5); d.text('Hello', 10, 10); return d.output('arraybuffer') }`,
  },
}

/** Bundles with code splitting; "eager" = entry + static imports, "lazy" = dynamic-import chunks. */
async function measure(code) {
  const outdir = fs.mkdtempSync(path.join(os.tmpdir(), 'jspdf-lite-size-'))
  try {
    const r = await build({
      stdin: { contents: code, resolveDir: cmp, loader: 'js' },
      bundle: true, minify: true, format: 'esm', splitting: true, platform: 'browser', target: 'es2022',
      define: { 'process.env.NODE_ENV': '"production"' }, outdir, metafile: true, write: true, logLevel: 'error',
    })
    const outs = r.metafile.outputs
    const entry = Object.keys(outs).find((k) => outs[k].entryPoint)
    const eager = new Set()
    const stack = [entry]
    while (stack.length) {
      const k = stack.pop()
      if (eager.has(k)) continue
      eager.add(k)
      for (const i of outs[k].imports) if (i.kind === 'import-statement' && outs[i.path]) stack.push(i.path)
    }
    const sum = { eager: 0, lazy: 0 }
    for (const k of Object.keys(outs)) {
      if (!k.endsWith('.js')) continue
      // Metafile output paths are relative to esbuild's working directory (process.cwd()).
      const gz = zlib.gzipSync(fs.readFileSync(path.resolve(k)), { level: 9 }).length
      sum[eager.has(k) ? 'eager' : 'lazy'] += gz
    }
    return { eagerGzipKB: Math.round((sum.eager / 1024) * 10) / 10, lazyGzipKB: Math.round((sum.lazy / 1024) * 10) / 10 }
  } finally {
    fs.rmSync(outdir, { recursive: true, force: true })
  }
}

const results = []
for (const [scenario, libs] of Object.entries(scenarios)) {
  for (const [name, code] of Object.entries(libs)) {
    const m = await measure(code)
    results.push({ scenario, library: name === 'jspdf-lite' ? 'jspdf-lite (this repo)' : `${name}@${version(name)}`, ...m })
  }
}

const date = new Date().toISOString().slice(0, 10)
const env = { date, node: process.version, os: `${os.type()} ${os.release()}`, cpu: os.cpus()[0]?.model, esbuild: JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'esbuild', 'package.json'), 'utf8')).version }
fs.mkdirSync(path.join(root, 'docs', 'measurements'), { recursive: true })
fs.writeFileSync(path.join(root, 'docs', 'measurements', 'compare-size.json'), JSON.stringify({ env, results }, null, 2) + '\n')

console.table(results)
