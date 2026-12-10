// Creating PDFs in real browsers: text layout, WinAnsi text, shapes, colours, pages, total-pages alias
// and deflate. Every PDF is checked structurally and parsed with pdf.js in the same browser.
import { describe, expect, it } from 'vitest'
import {
  addPage, createPdf, getNumberOfPages, getTextWidth, putTotalPages, setFont, setFontSize, splitTextToSize,
  text, toBytes,
} from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'
import { contentStreams, inBrowser, validate } from './helpers.js'
import { buildSample, FIXED, PARAGRAPH } from './sample.js'

const MM = 72 / 25.4

describe.skipIf(!inBrowser)('creating PDFs in the browser', () => {
  it('aligns text left, centre and right at the expected x positions', async () => {
    const doc = createPdf(FIXED)
    setFontSize(doc, 12)
    const w = getTextWidth(doc, 'Aligned')
    text(doc, 'Aligned', 105, 20)
    text(doc, 'Aligned', 105, 40, { align: 'center' })
    text(doc, 'Aligned', 105, 60, { align: 'right' })
    const r = await validate(toBytes(doc))
    const xs = r.pages[0]?.items.filter((it) => it.str === 'Aligned').map((it) => it.x / MM) ?? []
    expect(xs).toHaveLength(3)
    expect(xs[0]).toBeCloseTo(105, 2)
    expect(xs[1]).toBeCloseTo(105 - w / 2, 2)
    expect(xs[2]).toBeCloseTo(105 - w, 2)
  })

  it('wraps to maxWidth and justifies every line but the last', async () => {
    const doc = createPdf(FIXED)
    setFontSize(doc, 11)
    const expected = splitTextToSize(doc, PARAGRAPH, 80)
    expect(expected.length).toBeGreaterThan(2)
    text(doc, PARAGRAPH, 20, 30, { maxWidth: 80, align: 'justify' })
    const bytes = toBytes(doc)
    const [stream] = await contentStreams(bytes)
    expect(stream?.text.match(/\] TJ\n/g)).toHaveLength(expected.length - 1)
    expect(stream?.text.match(/\) Tj\n/g)).toHaveLength(1)
    const r = await validate(bytes)
    const page = r.pages[0]
    // One baseline per wrapped line, and no words lost.
    expect(new Set(page?.items.filter((it) => it.str.trim() !== '').map((it) => Math.round(it.y)))).toHaveProperty('size', expected.length)
    expect(page?.text.replace(/\s+/g, '')).toBe(PARAGRAPH.replace(/\s+/g, ''))
  })

  it('rotates text with a text matrix', async () => {
    const doc = createPdf(FIXED)
    text(doc, 'Rotated 30', 50, 100, { angle: 30 })
    text(doc, 'Rotated 90', 100, 100, { angle: 90 })
    const bytes = toBytes(doc)
    const [stream] = await contentStreams(bytes)
    expect(stream?.text).toMatch(/0\.86603 0\.5 -0\.5 0\.86603 [\d.]+ [\d.]+ Tm/)
    expect(stream?.text).toMatch(/0 1 -1 0 [\d.]+ [\d.]+ Tm/)
    expect((await validate(bytes)).pages[0]?.text).toBe('Rotated 30Rotated 90')
  })

  it('encodes WinAnsi characters (€ é ü ß “ ” – •) that pdf.js decodes back', async () => {
    const doc = createPdf(FIXED)
    const s = 'Café €5 – “quoted” • naïve Müller Straße'
    for (const font of ['helvetica', 'times', 'courier'] as const) {
      setFont(doc, font)
      text(doc, s, 10, 20 + getNumberOfPages(doc))
      addPage(doc)
    }
    const r = await validate(toBytes(doc))
    expect(r.pages.slice(0, 3).map((p) => p.text)).toEqual([s, s, s])
  })

  it('draws shapes with RGB, CMYK and gray colours, dashes and line widths', async () => {
    const bytes = toBytes(buildSample(false))
    const [page1, page2] = await contentStreams(bytes)
    const ops = page1?.text ?? ''
    expect(page1?.compressed).toBe(false)
    expect(ops).toContain('0.7843 0 0 RG') // setDrawColor([200, 0, 0])
    expect(ops).toContain('0 0.5 1 0 k') // setFillColor({ cmyk })
    expect(ops).toContain('0.0784 0.1569 0.6275 rg') // setTextColor([20, 40, 160])
    expect(ops).toMatch(/ re B\n/) // rect 'FD'
    expect(ops).toMatch(/ c h S\n[^\n]* c f\n[^\n]* c S\n/) // curves: roundedRect (S), circle (F), ellipse (S)
    expect(ops).toMatch(/ l h B\n/) // triangle 'FD'
    expect(ops).toMatch(/\[[\d. ]+\] [\d.]+ d\n/) // dash pattern
    expect(ops).toMatch(/[\d.]+ w\n/) // line width
    expect(page2?.text).toContain('0.902 g') // setFillColor(230): gray
    const r = await validate(bytes)
    expect(r.pages).toHaveLength(2)
  })

  it('writes several pages with their own sizes and replaces the total-pages alias', async () => {
    const doc = createPdf(FIXED)
    putTotalPages(doc, '{total}')
    const formats = [['a4', 'portrait'], ['letter', 'landscape'], ['a5', 'portrait'], [[100, 50], 'landscape']] as const
    formats.forEach(([format, orientation], i) => {
      if (i > 0) addPage(doc, format, orientation)
      text(doc, `Page ${i + 1} of {total}`, 10, 10)
    })
    expect(getNumberOfPages(doc)).toBe(4)
    const r = await validate(toBytes(doc))
    expect(r.pages.map((p) => p.text)).toEqual(['Page 1 of 4', 'Page 2 of 4', 'Page 3 of 4', 'Page 4 of 4'])
    expect(r.pages.map((p) => [Math.round(p.width), Math.round(p.height)])).toEqual([
      [595, 842], [792, 612], [420, 595], [283, 142],
    ])
  })

  it('compresses content with deflate; the browser inflates it to the uncompressed stream', async () => {
    const make = (compress: boolean): Uint8Array => {
      const d = createPdf(compress ? { ...FIXED, compress: deflate } : FIXED)
      for (let i = 0; i < 50; i++) text(d, `Line ${i} of repetitive content`, 10, 10 + i * 5)
      return toBytes(d)
    }
    const plain = make(false)
    const packed = make(true)
    expect(packed.length).toBeLessThan(plain.length / 2)
    const [a] = await contentStreams(plain)
    const [b] = await contentStreams(packed)
    expect(b?.compressed).toBe(true)
    expect(b?.text).toBe(a?.text) // DecompressionStream('deflate') accepts jspdf-lite's zlib output
    const r = await validate(packed)
    expect(r.pages[0]?.text).toContain('Line 49 of repetitive content')
  })

  it('reads the full sample (compressed) with the expected text on both pages', async () => {
    const r = await validate(toBytes(buildSample(true)))
    expect(r.pages.map((p) => [Math.round(p.width), Math.round(p.height)])).toEqual([[595, 842], [792, 612]])
    const p1 = r.pages[0]?.text ?? ''
    expect(p1).toContain('Invoice #1042')
    expect(p1).toContain('Total: €120.00 – café, naïve, Müller')
    expect(p1).toContain('Rotated')
    expect(p1).toContain('Page 1 of 2')
    expect(r.pages[1]?.text).toBe('Page 2 of 2: €, é, ü, ß, “quotes”line oneline two')
  })
})
