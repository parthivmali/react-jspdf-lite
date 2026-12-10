/* global console */
// Node ESM consumer: every subpath export, package.json export, file output, and the browser helpers'
// error in Node. Writes out.pdf for scripts/consumer-smoke.mjs to validate.
import * as core from 'jspdf-lite'
import * as compress from 'jspdf-lite/compress'
import * as browser from 'jspdf-lite/browser'
import * as node from 'jspdf-lite/node'
import pkg from 'jspdf-lite/package.json' with { type: 'json' }

const doc = core.createPdf({ compress: compress.deflate })
core.text(doc, 'Hello from Node ESM', 10, 10)
const bytes = core.toBytes(doc)
if (!(bytes instanceof Uint8Array) || bytes.length < 200) throw new Error('bad output')
if (typeof browser.save !== 'function' || typeof node.saveToFile !== 'function') throw new Error('missing exports')
try {
  browser.save(doc)
  throw new Error('save() did not throw in Node')
} catch (e) {
  if (!(e instanceof core.PdfError) || e.code !== 'E_PLATFORM') throw e
}
await node.saveToFile(doc, 'out.pdf')
console.log(`${pkg.name}@${pkg.version} ${bytes.length} bytes`)
