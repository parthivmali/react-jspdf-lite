import { describe, expect, it, vi } from 'vitest'
import {
  createPdf, getFont, getFontList, getFontSize, getLineHeight, getTextDimensions, getTextWidth, PdfError,
  setCharSpace, setFont, setFontSize, setLineHeightFactor, setTextColor, splitTextToSize, text, toBytes,
  type PdfWarning,
} from 'jspdf-lite'
import { winAnsiCode } from '../src/lib/text/standard-fonts.js'
import { contentStreams, FIXED, pdftotext, readWithPdfJs } from './helpers/pdf.js'

const pt = (doc: ReturnType<typeof createPdf>): string => contentStreams(toBytes(doc))[0] ?? ''

describe('fonts', () => {
  it('defaults to Helvetica 16pt like jsPDF', () => {
    const doc = createPdf()
    expect(getFont(doc)).toEqual({ family: 'helvetica', style: 'normal', id: 'Helvetica' })
    expect(getFontSize(doc)).toBe(16)
  })

  it('resolves every standard family and style, with aliases', () => {
    const doc = createPdf()
    const cases: [string, string | undefined, string | number | undefined, string][] = [
      ['helvetica', 'bold', undefined, 'Helvetica-Bold'],
      ['Helvetica', 'italic', undefined, 'Helvetica-Oblique'],
      ['helvetica', 'oblique', undefined, 'Helvetica-Oblique'],
      ['helvetica', 'bolditalic', undefined, 'Helvetica-BoldOblique'],
      ['helvetica', 'bold-oblique', undefined, 'Helvetica-BoldOblique'],
      ['times', undefined, undefined, 'Times-Roman'],
      ['times', 'normal', 700, 'Times-Bold'],
      ['times', 'italic', 'bold', 'Times-BoldItalic'],
      ['times', 'roman', undefined, 'Times-Roman'],
      ['courier', 'bolditalic', undefined, 'Courier-BoldOblique'],
      ['courier', 'regular', 400, 'Courier'],
      ['symbol', 'bold', undefined, 'Symbol'],
      ['zapfdingbats', undefined, undefined, 'ZapfDingbats'],
    ]
    for (const [fam, style, weight, id] of cases) {
      setFont(doc, fam, style, weight)
      expect(getFont(doc).id, `${fam} ${style} ${weight}`).toBe(id)
    }
    expect(Object.keys(getFontList(doc))).toEqual(['helvetica', 'times', 'courier', 'symbol', 'zapfdingbats'])
  })

  it('throws E_FONT for unknown fonts and styles', () => {
    const doc = createPdf()
    expect(() => setFont(doc, 'comic sans')).toThrowError(expect.objectContaining({ code: 'E_FONT' }))
    expect(() => setFont(doc, 'helvetica', 'heavy')).toThrowError(PdfError)
  })
})

describe('measurement', () => {
  it('measures with AFM widths, font size and character spacing', () => {
    const doc = createPdf({ unit: 'pt' })
    // H 722 + e 556 + l 222 + l 222 + o 556 = 2278 / 1000 em
    expect(getTextWidth(doc, 'Hello')).toBeCloseTo(36.448, 6)
    expect(getTextWidth(doc, 'Hello', { fontSize: 10 })).toBeCloseTo(22.78, 6)
    expect(getTextWidth(doc, 'Hello', { font: 'courier' })).toBeCloseTo(5 * 600 * 16 / 1000, 6)
    expect(getTextWidth(doc, 'Hello', { font: 'helvetica', fontStyle: 'bold' })).toBeCloseTo((722 + 556 + 278 + 278 + 611) * 16 / 1000, 6)
    expect(getTextWidth(doc, 'ab', { charSpace: 2 })).toBeCloseTo((556 + 556) * 16 / 1000 + 4, 6)
    setCharSpace(doc, 1)
    expect(getTextWidth(doc, 'ab')).toBeCloseTo((556 + 556) * 16 / 1000 + 2, 6)
    expect(getTextWidth(doc, '')).toBe(0)
    // Unmappable characters are measured as "?"
    expect(getTextWidth(doc, '漢', { charSpace: 0 })).toBeCloseTo(556 * 16 / 1000, 6)
  })

  it('measures in document units', () => {
    const doc = createPdf({ unit: 'mm' })
    expect(getTextWidth(doc, 'Hello')).toBeCloseTo(36.448 / (72 / 25.4), 6)
  })

  it('computes multi-line dimensions', () => {
    const doc = createPdf({ unit: 'pt' })
    setFontSize(doc, 10)
    const d = getTextDimensions(doc, 'a\nlonger line')
    expect(d.w).toBeCloseTo(getTextWidth(doc, 'longer line'), 6)
    expect(d.h).toBeCloseTo(10 + 11.5, 6)
    expect(getTextDimensions(doc, []).h).toBe(0)
    expect(getTextDimensions(doc, ['x']).h).toBe(10)
    setLineHeightFactor(doc, 2)
    expect(getLineHeight(doc)).toBe(20)
    expect(() => setLineHeightFactor(doc, 0)).toThrowError(PdfError)
    expect(() => setFontSize(doc, -1)).toThrowError(PdfError)
    expect(() => setCharSpace(doc, NaN)).toThrowError(PdfError)
  })
})

describe('splitTextToSize', () => {
  it('wraps at spaces and keeps paragraphs', () => {
    const doc = createPdf({ unit: 'pt' })
    setFontSize(doc, 10)
    const lines = splitTextToSize(doc, 'The quick brown fox jumps over the lazy dog\n\nNext paragraph', 80)
    for (const l of lines) expect(getTextWidth(doc, l)).toBeLessThanOrEqual(80)
    expect(lines.join(' ').replace(/\s+/g, ' ')).toBe('The quick brown fox jumps over the lazy dog Next paragraph')
    expect(lines).toContain('')
    expect(splitTextToSize(doc, ['a b', 'c'], 1000)).toEqual(['a b', 'c'])
  })

  it('RT-TEXT-WRAP-NOSPACE [jspdf#3644] breaks words with no spaces between characters', () => {
    const doc = createPdf({ unit: 'pt' })
    setFontSize(doc, 10)
    const long = 'Supercalifragilisticexpialidocious'.repeat(3)
    const lines = splitTextToSize(doc, `short ${long} end`, 60)
    expect(lines[0]).toBe('short')
    for (const l of lines) expect(getTextWidth(doc, l)).toBeLessThanOrEqual(60 + 1e-9)
    // No characters lost; the last fragment of the broken word shares a line with "end".
    expect(lines.join('').replace(/ /g, '')).toBe(`short${long}end`)
    expect(lines.at(-1)?.endsWith(' end')).toBe(true)
    // A single character wider than the limit is still emitted (never an infinite loop).
    expect(splitTextToSize(doc, 'WW', 1)).toEqual(['W', 'W'])
  })

  it('keeps surrogate pairs together when breaking', () => {
    const doc = createPdf({ unit: 'pt' })
    const lines = splitTextToSize(doc, '😀😀😀', 1)
    expect(lines).toEqual(['😀', '😀', '😀'])
  })

  it('rejects invalid widths', () => {
    const doc = createPdf()
    for (const w of [0, -5, NaN, Infinity]) expect(() => splitTextToSize(doc, 'x', w)).toThrowError(PdfError)
  })
})

describe('text()', () => {
  it('places the baseline at y measured from the top', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    text(doc, 'A', 10, 100)
    expect(pt(doc)).toContain(`1 0 0 1 10 ${(841.89 - 100).toFixed(2).replace(/0$/, '')} Tm`)
  })

  it('RT-TEXT-ALIGN [jspdf#2011] right- and center-aligns using the same metrics as the viewer', async () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    setFontSize(doc, 12)
    text(doc, 'WWW right aligned', 300, 100, { align: 'right' })
    text(doc, 'centered text', 300, 200, { align: 'center' })
    const r = await readWithPdfJs(toBytes(doc))
    const items = r.pages[0]?.items ?? []
    const right = items.find((i) => i.str.startsWith('WWW'))
    const center = items.find((i) => i.str.startsWith('centered'))
    expect((right?.x ?? 0) + (right?.width ?? 0)).toBeCloseTo(300, 1)
    expect((center?.x ?? 0) + (center?.width ?? 0) / 2).toBeCloseTo(300, 1)
  })

  it('draws multi-line text with the line height factor', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    setFontSize(doc, 10)
    text(doc, ['one', 'two'], 0, 0, { lineHeightFactor: 2 })
    const c = pt(doc)
    expect(c).toContain('1 0 0 1 0 841.89 Tm')
    expect(c).toContain('1 0 0 1 0 821.89 Tm')
  })

  it('wraps to maxWidth and justifies all but the last line of each paragraph', async () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    setFontSize(doc, 10)
    const body = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore.'
    text(doc, `${body}\nShort last.`, 50, 100, { maxWidth: 150, align: 'justify' })
    const c = pt(doc)
    expect(c).toMatch(/\[\(Lorem \)-?[\d.]+\(ipsum /)
    expect(c).toContain('(Short last.) Tj')
    const r = await readWithPdfJs(toBytes(doc))
    const firstLine = (r.pages[0]?.items ?? []).filter((i) => Math.abs(i.y - (841.89 - 100)) < 0.5)
    const end = Math.max(...firstLine.map((i) => i.x + i.width))
    expect(end).toBeCloseTo(200, 0)
  })

  it('rotates text around the anchor', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    text(doc, 'up', 100, 100, { angle: 90 })
    expect(pt(doc)).toContain('0 1 -1 0 100 741.89 Tm')
  })

  it('aligns rotated multi-line text along the rotated axes', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    setFontSize(doc, 10)
    text(doc, ['a', 'b'], 100, 100, { angle: 90, align: 'right' })
    const c = pt(doc)
    // Line 2 moves +x (down the rotated baseline normal); right alignment moves -y by the width.
    const w = 556 * 10 / 1000
    expect(c).toContain(`0 1 -1 0 100 ${Number((741.89 - w).toFixed(3))} Tm`)
    expect(c).toContain(`0 1 -1 0 111.5 ${Number((741.89 - w).toFixed(3))} Tm`)
  })

  it('supports every baseline mode with font metrics', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    setFontSize(doc, 10)
    const ys: Record<string, number> = {}
    for (const b of ['alphabetic', 'top', 'middle', 'bottom', 'hanging', 'ideographic'] as const) {
      const d = createPdf({ ...FIXED, unit: 'pt' })
      setFontSize(d, 10)
      text(d, 'x', 0, 100, { baseline: b })
      ys[b] = Number(/1 0 0 1 0 ([\d.]+) Tm/.exec(pt(d))?.[1])
    }
    expect(ys['alphabetic']).toBeCloseTo(741.89, 3)
    expect(ys['top']).toBeCloseTo(741.89 - 7.18, 3)
    expect(ys['middle']).toBeCloseTo(741.89 - (7.18 - 2.07) / 2, 3)
    expect(ys['bottom']).toBeCloseTo(741.89 + 2.07, 3)
    expect(ys['hanging']).toBeCloseTo(741.89 - 7.18, 3)
    expect(ys['ideographic']).toBeCloseTo(741.89 + 2.07, 3)
    expect(() => text(doc, 'x', 0, 0, { baseline: 'center' as never })).toThrowError(PdfError)
  })

  it('emits rendering mode, character spacing, horizontal scale and stroke state', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    text(doc, 'outline', 10, 10, { renderingMode: 'stroke', charSpace: 2, horizontalScale: 0.5 })
    text(doc, 'mode 7', 10, 30, { renderingMode: 7 })
    const c = pt(doc)
    expect(c).toContain('1 Tr')
    expect(c).toContain('7 Tr')
    expect(c).toContain('2 Tc')
    expect(c).toContain('50 Tz')
    // Stroke modes emit the line width; black stroke is the PDF default and is not restated.
    expect(c).toContain('0.2 w')
    expect(c).not.toContain('0 G')
    expect(() => text(doc, 'x', 0, 0, { renderingMode: 9 as never })).toThrowError(PdfError)
    expect(() => text(doc, 'x', 0, 0, { renderingMode: 'glow' as never })).toThrowError(PdfError)
    expect(() => text(doc, 'x', 0, 0, { horizontalScale: 0 })).toThrowError(PdfError)
  })

  it('emits state operators only when they change (lazy graphics state)', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    text(doc, 'a', 10, 10)
    text(doc, 'b', 10, 20)
    setTextColor(doc, '#ff0000')
    text(doc, 'c', 10, 30)
    const c = pt(doc)
    expect(c.match(/Tf/g)).toHaveLength(1)
    expect(c.match(/ rg/g)).toHaveLength(1)
    // Black fill is the PDF default, so it is never written.
    expect(c).not.toMatch(/^0 g$/m)
  })

  it('encodes WinAnsi characters and warns about unmappable ones (RT-TEXT-UNICODE)', async () => {
    const warnings: PdfWarning[] = []
    const doc = createPdf({ ...FIXED, onWarning: (w) => warnings.push(w) })
    text(doc, 'Café €5 – “quoted” • Ÿ\tend', 10, 10)
    text(doc, '漢字', 10, 20)
    const r = await readWithPdfJs(toBytes(doc))
    expect(r.pages[0]?.text).toContain('Café €5 – “quoted” • Ÿ end')
    expect(r.pages[0]?.text).toContain('??')
    expect(warnings).toHaveLength(2)
    expect(warnings[0]?.code).toBe('W_UNMAPPABLE_CHAR')
    expect(warnings[0]?.message).toContain('U+6F22')
    const p = pdftotext(toBytes(doc), 'winansi.pdf')
    if (p !== null) expect(p).toContain('Café €5')
  })

  it('maps WinAnsi codes like ISO 32000-1 Annex D', () => {
    expect(winAnsiCode(0x41)).toBe(0x41)
    expect(winAnsiCode(0xe9)).toBe(0xe9)
    expect(winAnsiCode(0x20ac)).toBe(0x80)
    expect(winAnsiCode(0x0178)).toBe(0x9f)
    expect(winAnsiCode(0x09)).toBe(0x20)
    expect(winAnsiCode(0x0a)).toBe(-1)
    expect(winAnsiCode(0x81)).toBe(-1)
    expect(winAnsiCode(0x4e00)).toBe(-1)
  })

  it('passes byte codes through for Symbol and ZapfDingbats', async () => {
    const warn = vi.fn()
    const doc = createPdf({ ...FIXED, onWarning: warn })
    setFont(doc, 'symbol')
    text(doc, 'abg', 10, 10)
    setFont(doc, 'zapfdingbats')
    text(doc, '4✓', 10, 20)
    const c = pt(doc)
    expect(c).toContain('(abg) Tj')
    expect(c).toContain('(4?) Tj')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(getTextWidth(doc, '4')).toBeGreaterThan(0)
    const s = Buffer.from(toBytes(doc)).toString('latin1')
    expect(s).toContain('/BaseFont/Symbol>>')
    expect(s).toContain('/BaseFont/ZapfDingbats>>')
  })
})
