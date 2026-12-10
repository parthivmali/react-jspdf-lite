import { describe, expect, it } from 'vitest'
import {
  addPage, createPdf, setDocumentProperties, setFont, setTextColor, text, toBytes, PdfError,
} from 'jspdf-lite'
import { checkStructure, FIXED, FULL, readWithPdfJs } from './helpers/pdf.js'

const HOSTILE: [string, string, string, string, string] = [
  ') Tj ET /JS (app.alert(1)) BT (',
  '\\) Tj\n/S /JavaScript',
  '>> endobj 99 0 obj << /Type /Action /S /JavaScript /JS (x) >>',
  'endstream\nendobj\ntrailer',
  '\r\n%%EOF\n',
]

describe('RT-SEC-STRING-INJECT: user strings stay inside their string objects', () => {
  it('keeps hostile text inside the content string (jsPDF GHSA-7x6v class)', async () => {
    const doc = createPdf(FIXED)
    HOSTILE.forEach((h, i) => text(doc, h.replace(/[\r\n]/g, ' '), 10, 10 + i * 10))
    const bytes = toBytes(doc)
    checkStructure(bytes)
    const s = Buffer.from(bytes).toString('latin1')
    // The hostile text is present only in escaped form, inside a string operand of Tj.
    expect(s).toContain('(\\) Tj ET /JS \\(app.alert\\(1\\)\\) BT \\() Tj')
    expect(s).toContain('(>> endobj 99 0 obj << /Type /Action /S /JavaScript /JS \\(x\\) >>) Tj')
    const r = await readWithPdfJs(bytes)
    // pdf.js reports leading/trailing spaces as separate items, so compare trimmed strings.
    const got = (r.pages[0]?.items ?? []).map((i) => i.str.trim())
    for (const h of HOSTILE) expect(got).toContain(h.replace(/[\r\n]/g, ' ').trim())
  })

  it('keeps hostile metadata inside the info strings', async () => {
    const doc = createPdf(FIXED)
    setDocumentProperties(doc, { title: HOSTILE[2], author: HOSTILE[0], subject: HOSTILE[4] })
    const bytes = toBytes(doc)
    checkStructure(bytes)
    const { info } = await readWithPdfJs(bytes)
    expect(info['Title']).toBe(HOSTILE[2])
    expect(info['Author']).toBe(HOSTILE[0])
    expect(info['Subject']).toBe(HOSTILE[4])
  })

  it('rejects colour strings instead of copying them into the file', () => {
    const doc = createPdf()
    expect(() => setTextColor(doc, '1 0 0 rg /JS (x)')).toThrowError(PdfError)
    expect(() => setFont(doc, 'Helvetica/JS')).toThrowError(PdfError)
  })

  it('rejects non-finite coordinates instead of writing NaN', () => {
    const doc = createPdf()
    expect(() => text(doc, 'x', NaN, 10)).toThrowError(expect.objectContaining({ code: 'E_NUMBER' }))
    expect(() => text(doc, 'x', 10, Infinity)).toThrowError(PdfError)
  })
})

describe('RT-SEC-STATE [GHSA-cjw8-79x6-5cj4]: no state shared between documents', () => {
  it('interleaved documents do not affect each other', async () => {
    const a = createPdf(FIXED)
    const b = createPdf(FIXED)
    setFont(a, 'courier', 'bold')
    setTextColor(a, '#ff0000')
    text(a, 'doc A', 10, 10)
    text(b, 'doc B', 10, 10)
    setDocumentProperties(a, { title: 'A' })
    const sa = Buffer.from(toBytes(a)).toString('latin1')
    const sb = Buffer.from(toBytes(b)).toString('latin1')
    expect(sa).toContain('Courier-Bold')
    expect(sb).not.toContain('Courier')
    expect(sb).not.toContain('1 0 0 rg')
    expect(sb).not.toContain('/Title')
    expect((await readWithPdfJs(toBytes(b))).pages[0]?.text).toBe('doc B')
  })

  it('handles concurrent async document generation', async () => {
    const make = async (i: number): Promise<string> => {
      const d = createPdf(FIXED)
      await Promise.resolve()
      text(d, `request ${i}`, 10, 10)
      await new Promise((r) => setTimeout(r, i % 3))
      return (await readWithPdfJs(toBytes(d))).pages[0]?.text ?? ''
    }
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => make(i)))
    results.forEach((t, i) => expect(t).toBe(`request ${i}`))
  })
})

describe('RT-LARGE-DOC [jspdf#1724]: large documents', () => {
  it('writes 1,000 pages (100 in the fast suite) without building one giant string', async () => {
    const PAGES = FULL ? 1000 : 100
    const doc = createPdf(FIXED)
    const t0 = performance.now()
    for (let p = 0; p < PAGES; p++) {
      if (p > 0) addPage(doc)
      for (let l = 0; l < 40; l++) text(doc, `Page ${p + 1} line ${l + 1} — some ordinary report text`, 10, 10 + l * 6)
    }
    const bytes = toBytes(doc)
    const ms = performance.now() - t0
    expect(checkStructure(bytes).objects).toBe(PAGES * 2 + 5)
    const r = await readWithPdfJs(bytes)
    expect(r.pages).toHaveLength(PAGES)
    expect(r.pages[PAGES - 1]?.text).toContain(`Page ${PAGES} line 40`)
    // Generous bound: this is a smoke check, not a benchmark (§13: no flaky timing tests).
    expect(ms).toBeLessThan(15_000)
  }, 60_000)
})
