// Fixed sample documents shared by the browser suite and the Node parity test
// (tests/browser-parity.test.ts). Only the public API; no Node or DOM APIs.
import {
  addPage, circle, createPdf, ellipse, line, putTotalPages, rect, roundedRect, setDrawColor, setFillColor,
  setFont, setFontSize, setLineDashPattern, setLineWidth, setTextColor, text, toBytes, triangle,
  type PdfDocument,
} from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'

/** Deterministic options for byte-exact tests (same values as tests/helpers/pdf.ts). */
export const FIXED = { creationDate: new Date(Date.UTC(2026, 10, 30, 12, 0, 0)), fileId: '0123456789abcdef0123456789abcdef' } as const

export const PARAGRAPH = 'jspdf-lite writes PDF files in browsers, Node and workers with the same API and no dependencies at all.'

/**
 * Two-page document with text (alignment, wrapping, justification, rotation, WinAnsi characters),
 * shapes, colours and the total-pages alias. `compressed` adds deflate.
 */
export function buildSample(compressed: boolean): PdfDocument {
  const doc = createPdf(compressed ? { ...FIXED, compress: deflate } : { ...FIXED })
  putTotalPages(doc, '{total}')

  setFont(doc, 'helvetica', 'bold')
  setFontSize(doc, 18)
  setTextColor(doc, [20, 40, 160])
  text(doc, 'Invoice #1042', 105, 20, { align: 'center' })

  setFont(doc, 'helvetica', 'normal')
  setFontSize(doc, 11)
  setTextColor(doc, '#000000')
  text(doc, 'Total: €120.00 – café, naïve, Müller', 190, 32, { align: 'right' })
  text(doc, PARAGRAPH, 20, 45, { maxWidth: 80, align: 'justify' })
  text(doc, 'Rotated', 150, 80, { angle: 30 })
  text(doc, 'Page 1 of {total}', 20, 285)

  setDrawColor(doc, [200, 0, 0])
  setFillColor(doc, { cmyk: [0, 0.5, 1, 0] })
  setLineWidth(doc, 0.5)
  rect(doc, 20, 100, 60, 30, 'FD')
  roundedRect(doc, 90, 100, 40, 30, 4, 4, 'S')
  circle(doc, 160, 115, 12, 'F')
  ellipse(doc, 50, 160, 25, 10, 'S')
  triangle(doc, 100, 170, 130, 140, 160, 170, 'FD')
  setLineDashPattern(doc, [2, 1])
  line(doc, 20, 190, 190, 190)

  addPage(doc, 'letter', 'landscape')
  setFont(doc, 'times', 'italic')
  setFillColor(doc, 230)
  rect(doc, 10, 10, 100, 20, 'F')
  text(doc, 'Page 2 of {total}: €, é, ü, ß, “quotes”', 15, 22)
  setFont(doc, 'courier')
  text(doc, ['line one', 'line two'], 15, 50)
  return doc
}

/** Bytes of the parity sample; tests/browser-parity.test.ts locks their SHA-256 in Node. */
export function paritySampleBytes(): Uint8Array {
  return toBytes(buildSample(true))
}

/** SHA-256 (hex) of `paritySampleBytes()` as computed in Node. Must match in every browser. */
export const PARITY_SHA256 = '4dac94b1fe9a6aa26c855e3f79354617703b6b44f52d7e30d1d061bbdd62a4bf'
