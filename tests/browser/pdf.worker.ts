// Module Web Worker for worker.browser.test.ts: builds PDFs with jspdf-lite off the main thread and
// transfers the bytes back. No DOM here, so jspdf-lite/browser must refuse with E_PLATFORM.
import { createPdf, PdfError, text, toBlob, toBytes } from 'jspdf-lite'
import { save } from 'jspdf-lite/browser'
import { deflate } from 'jspdf-lite/compress'
import { FIXED, paritySampleBytes } from './sample.js'

export interface WorkerRequest { lines: readonly string[] }
export interface WorkerResponse {
  bytes: Uint8Array
  parity: Uint8Array
  blobSize: number
  hasDocument: boolean
  saveError: string
}

self.addEventListener('message', (e: MessageEvent<WorkerRequest>) => {
  const doc = createPdf({ ...FIXED, compress: deflate })
  e.data.lines.forEach((line, i) => text(doc, line, 10, 20 + i * 10))
  const bytes = toBytes(doc)
  let saveError = 'none'
  try {
    save(doc)
  } catch (err) {
    saveError = err instanceof PdfError ? err.code : String(err)
  }
  const parity = paritySampleBytes()
  const response: WorkerResponse = { bytes, parity, blobSize: toBlob(doc).size, hasDocument: typeof document !== 'undefined', saveError }
  self.postMessage(response, { transfer: [bytes.buffer, parity.buffer] })
})
