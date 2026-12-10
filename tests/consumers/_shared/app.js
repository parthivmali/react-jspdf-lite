/* global document, URL, fetch, btoa */
// Browser app shared by the bundler consumers (copied next to each consumer's main.js). It uses the main
// entry, /compress and /browser, then reports the result in the DOM for scripts/consumer-smoke.mjs.
import { createPdf, setFont, text, rect, toBytes } from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'
import { toObjectUrl } from 'jspdf-lite/browser'

export async function run(label) {
  const out = document.getElementById('result')
  try {
    const doc = createPdf({ format: 'a4', unit: 'mm', compress: deflate })
    setFont(doc, 'helvetica', 'bold')
    text(doc, `Hello from ${label}`, 20, 25)
    rect(doc, 20, 30, 170, 0.5, 'F')
    const bytes = toBytes(doc)

    // /browser: the blob: URL must serve the same bytes.
    const url = toObjectUrl(doc)
    const viaBlob = new Uint8Array(await (await fetch(url)).arrayBuffer())
    URL.revokeObjectURL(url)
    if (viaBlob.length !== bytes.length || viaBlob.some((b, i) => b !== bytes[i])) throw new Error('toObjectUrl bytes differ from toBytes')

    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
    out.dataset.pdf = btoa(bin)
    out.dataset.length = String(bytes.length)
    out.dataset.header = bin.slice(0, 5)
    out.textContent = `${bin.slice(0, 5)} ${bytes.length} bytes`
    out.dataset.status = 'ok'
  } catch (e) {
    out.textContent = String((e && e.stack) || e)
    out.dataset.status = 'error'
  }
}
