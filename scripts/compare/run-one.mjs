// Runs one benchmark task for one library in this (fresh) process and prints JSON.
// Usage: node run-one.mjs <jspdf-lite|jspdf> <lines>
// Task "text report": <lines> lines of text, 40 per page, a filled header bar per page, compressed.
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [lib, linesArg] = process.argv.slice(2)
const lines = Number(linesArg)
const root = path.resolve(import.meta.dirname, '..', '..')
const PER_PAGE = 40
const rssBefore = process.memoryUsage().rss

const t0 = performance.now()
let task
if (lib === 'jspdf-lite') {
  const core = await import(pathToFileURL(path.join(root, 'dist-lib', 'entries', 'index.js')).href)
  const { deflate } = await import(pathToFileURL(path.join(root, 'dist-lib', 'entries', 'compress.js')).href)
  task = (n) => {
    const doc = core.createPdf({ compress: deflate })
    core.setFontSize(doc, 10)
    core.setFillColor(doc, '#e8eef7')
    for (let i = 0; i < n; i++) {
      const row = i % PER_PAGE
      if (row === 0) {
        if (i > 0) core.addPage(doc)
        core.rect(doc, 10, 8, 190, 10, 'F')
        core.text(doc, `Report page ${i / PER_PAGE + 1}`, 12, 15)
      }
      core.text(doc, `${i + 1}. Customer ${i % 997} ordered ${(i * 7) % 50} items for ${(i * 13.37).toFixed(2)} EUR`, 12, 26 + row * 6.5)
    }
    return core.toBytes(doc)
  }
} else if (lib === 'jspdf') {
  const { jsPDF } = await import(pathToFileURL(path.join(root, '.compare', 'node_modules', 'jspdf', 'dist', 'jspdf.node.min.js')).href)
  task = (n) => {
    const doc = new jsPDF({ compress: true })
    doc.setFontSize(10)
    doc.setFillColor('#e8eef7')
    for (let i = 0; i < n; i++) {
      const row = i % PER_PAGE
      if (row === 0) {
        if (i > 0) doc.addPage()
        doc.rect(10, 8, 190, 10, 'F')
        doc.text(`Report page ${i / PER_PAGE + 1}`, 12, 15)
      }
      doc.text(`${i + 1}. Customer ${i % 997} ordered ${(i * 7) % 50} items for ${(i * 13.37).toFixed(2)} EUR`, 12, 26 + row * 6.5)
    }
    return new Uint8Array(doc.output('arraybuffer'))
  }
} else {
  throw new Error(`unknown library ${lib}`)
}
const loadMs = performance.now() - t0

task(200) // warm-up
globalThis.gc?.()
const rssStart = process.memoryUsage().rss
let peak = rssStart
const sampler = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss) }, 10)
const t1 = performance.now()
const bytes = task(lines)
const ms = performance.now() - t1
clearInterval(sampler)
// Synchronous work blocks the sampler, so also use the OS high-water mark.
const maxRss = process.resourceUsage().maxRSS * 1024
peak = Math.max(peak, maxRss)

// Correctness: count page objects in the output.
const s = Buffer.from(bytes).toString('latin1')
const pageObjs = (s.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length
const expectedPages = Math.ceil(lines / PER_PAGE)
// Compressed object streams would hide page objects; neither library uses them, so a mismatch is a bug.
console.log(JSON.stringify({ lib, lines, ms, loadMs, peakRssMB: (peak - rssBefore) / 2 ** 20, bytes: bytes.length, pages: pageObjs, ok: pageObjs === expectedPages }))
