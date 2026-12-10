// Output lock (§14.2): representative documents are compared byte-for-byte with committed golden
// files in tests/golden/. An intended output change is accepted with JSPDF_LITE_UPDATE_GOLDEN=1 and must
// be explained in CHANGELOG.md. Every golden file is also parsed by pdf.js.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  addPage, circle, createPdf, line, putTotalPages, rect, roundedRect, setDocumentProperties, setDrawColor,
  setFillColor, setFont, setFontSize, setLineDashPattern, setLineWidth, setTextColor, text, toBytes, triangle,
  type PdfDocument,
} from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'
import { checkStructure, readWithPdfJs } from './helpers/pdf.js'

const DIR = path.resolve(import.meta.dirname, 'golden')
const UPDATE = process.env['JSPDF_LITE_UPDATE_GOLDEN'] === '1'

const samples: Record<string, () => PdfDocument> = {
  'hello': () => {
    const d = createPdf()
    text(d, 'Hello jspdf-lite', 20, 20)
    return d
  },
  'text-layout': () => {
    const d = createPdf({ unit: 'pt' })
    setFont(d, 'times', 'normal')
    setFontSize(d, 11)
    const body = 'jspdf-lite lays out text with Adobe metrics: wrapping, alignment, justification and rotation all use the same widths as the viewer. '
    text(d, body.repeat(3), 50, 60, { maxWidth: 240, align: 'justify' })
    text(d, 'Right aligned', 545, 200, { align: 'right' })
    text(d, 'Centered', 297, 220, { align: 'center' })
    text(d, 'Rotated 30°', 100, 400, { angle: 30 })
    setFont(d, 'courier', 'bold')
    setTextColor(d, '#1f6feb')
    text(d, 'Café €5 – “quotes”', 50, 450)
    return d
  },
  'shapes': () => {
    const d = createPdf({ unit: 'mm' })
    setLineWidth(d, 0.5)
    setDrawColor(d, [200, 0, 0])
    setFillColor(d, { cmyk: [0, 0.2, 0.6, 0] })
    rect(d, 10, 10, 60, 30, 'FD')
    roundedRect(d, 80, 10, 60, 30, 5, 5, 'S')
    circle(d, 40, 70, 15, 'F')
    triangle(d, 80, 85, 140, 85, 110, 55, 'FD')
    setLineDashPattern(d, [2, 1])
    line(d, 10, 100, 200, 100)
    return d
  },
  'multipage-compressed': () => {
    const d = createPdf({ compress: deflate })
    setDocumentProperties(d, { title: 'Golden', author: 'jspdf-lite tests' })
    putTotalPages(d, '{total}')
    for (let p = 1; p <= 3; p++) {
      if (p > 1) addPage(d)
      for (let l = 0; l < 30; l++) text(d, `Page ${p} of {total} — line ${l + 1}`, 15, 20 + l * 8)
    }
    return d
  },
}

describe('golden output (byte-exact)', () => {
  for (const [name, build] of Object.entries(samples)) {
    it(`${name}.pdf matches the committed golden file`, async () => {
      const bytes = toBytes(build())
      checkStructure(bytes)
      await readWithPdfJs(bytes)
      const file = path.join(DIR, `${name}.pdf`)
      // A missing golden is always a failure (also inside mutation-testing sandboxes, where silently
      // creating it would hide every output change). Create or update goldens only on purpose.
      if (UPDATE) {
        mkdirSync(DIR, { recursive: true })
        writeFileSync(file, bytes)
      }
      if (!existsSync(file)) throw new Error(`missing golden file tests/golden/${name}.pdf — run with JSPDF_LITE_UPDATE_GOLDEN=1`)
      expect(Buffer.from(bytes).equals(readFileSync(file)), `${name}.pdf differs from tests/golden — if intended, rerun with JSPDF_LITE_UPDATE_GOLDEN=1 and note it in CHANGELOG.md`).toBe(true)
    })
  }
})
