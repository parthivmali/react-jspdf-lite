// `jspdf-lite/compat` (TASK 1): the jsPDF-shaped class. Behaviour that must equal jsPDF is also
// checked against the real library in tests/differential.test.ts; this file pins the class itself:
// every member, every branch, and the error contract of every throw site.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { jsPDF, PdfError, type jsPDFOptions, type PdfErrorCode, type PdfWarning, type TextOptionsLight } from 'jspdf-lite/compat'
import { colorString, namedColor, parseColor } from '../src/lib/compat/color.js'
import { nodeFs, saveDocument, type NodeFs } from '../src/lib/compat/save.js'
import { createPdf } from '../src/lib/core/document.js'
import { contentStreams, FIXED } from './helpers/pdf.js'

const make = (o?: jsPDFOptions): jsPDF => new jsPDF(o).setFileId(FIXED.fileId).setCreationDate(FIXED.creationDate)
const bytes = (d: jsPDF): Uint8Array => new Uint8Array(d.output('arraybuffer'))
const page = (d: jsPDF, n = 0): string => contentStreams(bytes(d))[n] ?? ''
const latin1 = (b: Uint8Array): string => Buffer.from(b).toString('latin1')
const K = 72 / 25.4

afterEach(() => { vi.unstubAllGlobals() })

describe('construction', () => {
  it('defaults to one A4 portrait page in millimetres, Helvetica 16', () => {
    const d = make()
    expect(d.getNumberOfPages()).toBe(1)
    expect(d.getPageWidth()).toBeCloseTo(210.0015, 3)
    expect(d.getPageHeight()).toBeCloseTo(297.0, 1)
    expect(d.getFontSize()).toBe(16)
    expect(d.getFont().fontName).toBe('helvetica')
    expect(d.getLineWidth()).toBeCloseTo(0.200025, 6)
    expect(d.getLineHeightFactor()).toBe(1.15)
    expect(d.internal.scaleFactor).toBeCloseTo(K, 10)
  })

  it('accepts the options object and the positional form', () => {
    const a = make({ orientation: 'landscape', unit: 'cm', format: 'a5' })
    const b = new jsPDF('l', 'cm', 'a5')
    expect(a.getPageWidth()).toBeCloseTo(b.getPageWidth(), 10)
    expect(a.getPageWidth()).toBeGreaterThan(a.getPageHeight())
    expect(make({ orientation: 'p', format: [100, 200] }).getPageHeight()).toBeCloseTo(200, 6)
    expect(make({ orientation: 'LANDSCAPE' as never, format: 'A4' }).getPageWidth()).toBeGreaterThan(200)
    expect(make({ orientation: 'sideways' as never }).getPageWidth()).toBeCloseTo(210.0015, 3)
    expect(new jsPDF(null as never).getNumberOfPages()).toBe(1)
  })

  it('knows px, the px_scaling hotfix and every unit', () => {
    expect(make({ unit: 'px' }).internal.scaleFactor).toBeCloseTo(96 / 72, 10)
    expect(make({ unit: 'px', hotfixes: ['px_scaling'] }).internal.scaleFactor).toBeCloseTo(72 / 96, 10)
    for (const [unit, k] of [['pt', 1], ['in', 72], ['pc', 12], ['em', 12], ['ex', 6], ['mm', K]] as const) expect(make({ unit }).internal.scaleFactor).toBeCloseTo(k, 10)
  })

  it('writes /UserUnit and compresses on request', () => {
    expect(latin1(bytes(make({ userUnit: 2 })))).toContain('/UserUnit 2')
    expect(latin1(bytes(make({ userUnit: -3 })))).toContain('/UserUnit 3')
    expect(latin1(bytes(make({ userUnit: 1 })))).not.toContain('/UserUnit')
    expect(make({ userUnit: 2 }).getCurrentPageInfo().pageContext.userUnit).toBe(2)
    for (const d of [make({ compress: true }), make({ filters: ['FlateEncode'] }), new jsPDF('p', 'mm', 'a4', true)]) {
      d.text('compressed '.repeat(20), 10, 10)
      expect(latin1(bytes(d))).toContain('/FlateDecode')
    }
    expect(latin1(bytes(make({ compress: false }).text('plain', 10, 10)))).not.toContain('/FlateDecode')
  })

  it('reports fonts it had to substitute through onWarning', () => {
    const warnings: PdfWarning[] = []
    make({ onWarning: (w) => warnings.push(w) }).setFont('nonexistent', 'normal')
    expect(warnings).toEqual([{ code: 'W_FONT_FALLBACK', message: "Unable to look up font label for font 'nonexistent', 'normal'. Refer to getFontList() for available fonts." }])
  })

  it('has float precision options and exposes version and static getPageSize', () => {
    expect(make({ floatPrecision: 4 }).hpf(1.123456789)).toBe('1.1235')
    expect(make({ floatPrecision: 'smart' }).hpf(1.123456789)).toBe('1.12346')
    expect(make({ precision: 2 }).hpf(1.123456789)).toBe('1.12')
    expect(make({ putOnlyUsedFonts: true }).getNumberOfPages()).toBe(1)
    expect(jsPDF.version).toBe('4.2.1')
    expect(jsPDF.getPageSize('l', 'mm', 'a4')).toMatchObject({ unit: 'mm', orientation: 'l' })
    expect(jsPDF.getPageSize('l', 'mm', 'a4').width).toBeCloseTo(297, 0)
    expect(jsPDF.getPageSize({ unit: 'in', format: 'letter' })).toMatchObject({ width: 8.5, height: 11, unit: 'in', k: 72, orientation: 'p' })
    expect(jsPDF.getPageSize()).toMatchObject({ unit: 'mm', orientation: 'p' })
  })

  it('does not have members of later milestones, so feature detection stays truthful', () => {
    const d = make()
    for (const m of ['addImage', 'getImageProperties', 'autoTable', 'addFont', 'addFileToVFS', 'html', 'addField', 'link', 'textWithLink', 'outline', 'setGState', 'addGState', 'setCurrentTransformationMatrix', 'context2d', 'addJS', 'createAnnotation', 'viewerPreferences', 'setDisplayMode', 'addMetadata', 'cell', 'table', 'addSvgAsImage', 'processArabic', 'setR2L']) {
      expect(m in d, m).toBe(false)
    }
  })
})

describe('text', () => {
  it('draws at the jsPDF baseline: y measured from the top of the page', () => {
    const c = page(make().text('Hi', 10, 20))
    expect(c).toContain('/F1 16 Tf')
    expect(c).toContain(`1 0 0 1 ${(10 * K).toFixed(3)} ${(841.89 - 20 * K).toFixed(3)} Tm`)
    expect(c).toContain('(Hi) Tj')
  })

  it('moves the baseline like jsPDF: top, middle, hanging, bottom and ideographic', () => {
    const y = (baseline: NonNullable<TextOptionsLight['baseline']>): number => {
      const d = make().setFontSize(20).setLineHeightFactor(1.5)
      d.text('x', 0, 0, { baseline })
      return Number(/ ([-\d.]+) Tm/.exec(page(d))?.[1])
    }
    const base = y('alphabetic')
    expect(y('ideographic')).toBeCloseTo(base, 3)
    expect(base - y('top')).toBeCloseTo(10, 2) // size - d with d = size × (1.5 - 1)
    expect(base - y('middle')).toBeCloseTo(0, 2) // size / 2 - d
    expect(base - y('hanging')).toBeCloseTo(0, 2) // size - 2d
    expect(base - y('bottom')).toBeCloseTo(-10, 2) // -d
    expect(y('nonsense' as never)).toBeCloseTo(base, 3)
  })

  it('aligns, wraps, justifies, rotates and spaces', () => {
    const d = make().setFontSize(12)
    d.text('right', 100, 10, { align: 'right' }).text('centre', 100, 20, { align: 'center' }).text('left', 100, 30, { align: 'left' })
    d.text('word '.repeat(30), 10, 40, { maxWidth: 60, align: 'justify' })
    d.text('turn', 10, 100, { angle: 90 }).text('turn', 20, 100, { angle: 90, rotationDirection: 0 }).text('turn', 30, 100, { angle: 90, rotationDirection: 1 })
    d.text('wide', 10, 120, { horizontalScale: 2, charSpace: 1, lineHeightFactor: 2, renderingMode: 'stroke' })
    d.text('flags', 10, 130, { flags: { noBOM: true, autoencode: true } })
    const c = page(d)
    expect(c).toContain('0 1 -1 0 ')
    expect(c).toContain('0 -1 1 0 ')
    expect(c).toContain('200 Tz')
    expect(c).toContain(`${(1 * K).toFixed(3)} Tc`)
    expect(c).toContain('1 Tr')
    expect(c).toMatch(/\] TJ/)
  })

  it('accepts null options, array text and the legacy argument order', () => {
    const d = make()
    d.text('null options', 10, 10, null).text(['array', 'of lines'], 10, 20)
    ;(d as unknown as { text(x: number, y: number, t: string): jsPDF }).text(10, 50, 'legacy')
    const c = page(d)
    expect(c).toContain('(null options) Tj')
    expect(c).toContain('(array) Tj')
    expect(c).toContain('(of lines) Tj')
    expect(c).toContain('(legacy) Tj')
    expect(c).toContain(`${(841.89 - 50 * K).toFixed(3)} Tm`)
  })

  it('splits array items that contain line breaks (jsPDF writes a raw line feed)', () => {
    expect(page(make().text(['a', 'b\nc'], 10, 10))).toMatch(/\(a\) Tj[\s\S]*\(b\) Tj[\s\S]*\(c\) Tj/)
  })
})

describe('fonts', () => {
  it('selects families, styles and weights like jsPDF', () => {
    const f = (name: string, style?: string, weight?: string | number): string[] => {
      const d = make().setFont(name, style, weight)
      const g = d.getFont()
      return [g.fontName, g.fontStyle, g.id, g.postScriptName]
    }
    expect(f('helvetica')).toEqual(['helvetica', 'normal', 'F1', 'Helvetica'])
    expect(f('Courier', 'Oblique')).toEqual(['courier', 'italic', 'F7', 'Courier-Oblique'])
    expect(f('Times', 'BoldItalic')).toEqual(['times', 'bolditalic', 'F12', 'Times-BoldItalic'])
    expect(f('ZapfDingbats', '')[2]).toBe('F13')
    expect(f('symbol')[2]).toBe('F14')
    expect(f('helvetica', 'normal', 'bold')[1]).toBe('bold')
    expect(f('helvetica', 'normal', 700)[1]).toBe('bold')
    expect(f('helvetica', 'normal', 'normal')[1]).toBe('normal')
    expect(f('helvetica', 'normal', 400)[1]).toBe('normal')
    expect(f('helvetica', 'italic', 'normal')[1]).toBe('italic')
    expect(f('helvetica', 'italic', 'bold')[1]).toBe('bolditalic')
    expect(f('helvetica', 'normal', 500)[0]).toBe('times')
    expect(f('nonexistent', 'bold')).toEqual(['times', 'bold', 'F10', 'Times-Bold'])
    expect(f('helvetica', 'sideways')[1]).toBe('normal')
  })

  it('keeps the current style when only the family changes', () => {
    const d = make().setFont('courier', 'bold').setFont('times')
    expect(d.getFont().fontStyle).toBe('bold')
  })

  it('getFont(name, style) looks fonts up without selecting them and without warnings', () => {
    const warnings: PdfWarning[] = []
    const d = make({ onWarning: (w) => warnings.push(w) })
    expect(d.getFont('courier', 'bold')).toMatchObject({ fontName: 'courier', fontStyle: 'bold', encoding: 'WinAnsiEncoding', isStandardFont: true })
    expect(d.getFont('symbol').encoding).toBeNull()
    expect(d.getFont('zapfdingbats').encoding).toBeNull()
    expect(d.getFont('zzz').fontName).toBe('times')
    expect(d.getFont().fontName).toBe('helvetica')
    expect(warnings).toEqual([])
  })

  it('lists the fonts in the shape jsPDF uses', () => {
    const list = make().getFontList()
    expect(Object.keys(list)).toEqual(['helvetica', 'Helvetica', 'courier', 'Courier', 'times', 'Times', 'zapfdingbats', 'ZapfDingbats', 'symbol', 'Symbol'])
    expect(list['Times']).toEqual(['Roman', 'Bold', 'Italic', 'BoldItalic'])
    list['helvetica']?.push('x')
    expect(make().getFontList()['helvetica']).toHaveLength(4)
  })

  it('sets and reads size, character spacing and line height', () => {
    const d = make().setFontSize(20).setCharSpace(2).setLineHeightFactor(1.5)
    expect(d.getFontSize()).toBe(20)
    expect(d.getCharSpace()).toBe(2)
    expect(d.getLineHeightFactor()).toBe(1.5)
    expect(d.getLineHeight()).toBe(30)
    expect(d.internal.getLineHeight()).toBe(30)
    d.setLineHeightFactor(-1).setLineHeightFactor(NaN)
    expect(d.getLineHeightFactor()).toBe(1.5)
  })
})

describe('measuring', () => {
  it('measures widths from the exact AFM tables', () => {
    const d = make().setFontSize(10)
    expect(d.getTextWidth('W(W)W')).toBeCloseTo((34.98 / K), 5)
    expect(d.getTextWidth(String(42) as string)).toBeGreaterThan(0)
    expect(d.getStringUnitWidth('W(W)W')).toBeCloseTo(3.498, 10)
    expect(d.getStringUnitWidth('W', { font: d.getFont('courier') })).toBeCloseTo(0.6, 10)
    expect(d.getCharWidthsArray('Wi')).toEqual([0.944, 0.222])
    expect(d.getCharWidthsArray('ab', { font: d.getFont('courier', 'bold') })).toEqual([0.6, 0.6])
  })

  it('measures text blocks, wrapped text and arrays', () => {
    const d = make().setFontSize(10)
    const one = d.getTextDimensions('Hello')
    expect(one.h).toBeCloseTo(10 / K, 5)
    expect(d.getTextDimensions(['Hello', 'Hello']).h).toBeCloseTo((10 + 11.5) / K, 5)
    expect(d.getTextDimensions('Hello\nHello').h).toBeCloseTo((10 + 11.5) / K, 5)
    expect(d.getTextDimensions(12345 as never)).toEqual(d.getTextDimensions('12345'))
    expect(d.getTextDimensions('word '.repeat(20), { maxWidth: 30 }).h).toBeGreaterThan(one.h * 2)
    expect(d.getTextDimensions('Hello', { fontSize: 20 }).h).toBeCloseTo(20 / K, 5)
    expect(d.getTextDimensions('Hello', { font: d.getFont('courier') }).w).toBeCloseTo((5 * 6) / K, 5)
    expect(d.getTextDimensions('')).toEqual({ w: 0, h: 0 })
    expect(d.getTextDimensions(['', ''])).toEqual({ w: 0, h: 0 })
  })

  it('splits text to a width, in jsPDF argument order', () => {
    const d = make().setFontSize(10)
    expect(d.splitTextToSize('aaa bbb ccc', d.getTextWidth('aaa bbb') + 0.1)).toEqual(['aaa bbb', 'ccc'])
    expect(d.splitTextToSize(12345 as never, 100)).toEqual(['12345'])
    expect(d.splitTextToSize(['a b', 'c'], 100)).toEqual(['a b', 'c'])
    expect(d.splitTextToSize('aaa bbb ccc', 7, { fontSize: 5 })).toEqual(['aaa bbb', 'ccc'])
    expect(d.splitTextToSize('aaa aaa', 7, { fontName: 'courier', fontStyle: 'bold' })).toEqual(['aaa', 'aaa'])
    expect(d.splitTextToSize('aaa aaa', 7, { fontName: 'courier' })).toEqual(['aaa', 'aaa'])
    expect(d.splitTextToSize('x'.repeat(40), 10).length).toBeGreaterThan(1)
  })
})

describe('colours', () => {
  it('writes gray, RGB, hex, CMYK and named colours for text, fill and stroke', () => {
    const d = make()
    d.setTextColor(128).setFillColor(255, 0, 0).setDrawColor(0, 0, 255)
    d.setTextColor('#0f0').setFillColor('#336699').setDrawColor('crimson')
    d.setTextColor(0.1, 0.2, 0.3, 0.4).setFillColor(0, 0, 0, 1).setDrawColor(1, 1, 0, 0)
    d.text('x', 1, 1).rect(1, 1, 1, 1, 'FD')
    const c = page(d)
    expect(c).toContain('0.1 0.2 0.3 0.4 k')
    expect(c).toContain('0 0 0 1 k')
    expect(c).toContain('1 1 0 0 K')
  })

  it('reports colours as jsPDF does, with its rounding', () => {
    const d = make()
    expect(d.getTextColor()).toBe('#000000')
    d.setTextColor(255, 128, 0).setFillColor(12, 34, 56).setDrawColor('#abcdef')
    expect([d.getTextColor(), d.getFillColor(), d.getDrawColor()]).toEqual(['#ff8000', '#0c2138', '#aaccef'])
    d.setTextColor(200).setFillColor('#FFF').setDrawColor(0.1, 0.2, 0.3, 0.4)
    expect([d.getTextColor(), d.getFillColor(), d.getDrawColor()]).toEqual(['#c7c7c7', '#ffffff', '#897a6b'])
  })

  it('parses colours: names, hex, gray, RGB, CMYK', () => {
    expect(namedColor('Crimson')).toBe('#dc143c')
    expect(namedColor('YELLOWGREEN')).toBe('#9acd32')
    expect(namedColor('nope')).toBeUndefined()
    expect(parseColor('#f80', undefined, undefined, undefined)).toEqual({ core: '#ff8800', ch: [1, 136 / 255, 0] })
    expect(parseColor('red', undefined, undefined, undefined).core).toBe('#ff0000')
    expect(parseColor(51, undefined, undefined, undefined)).toEqual({ core: 51, ch: [0.2] })
    expect(parseColor(255, 0, 51, undefined)).toEqual({ core: [255, 0, 51], ch: [1, 0, 0.2] })
    expect(parseColor(0, 0.5, 1, 0.25)).toEqual({ core: { cmyk: [0, 0.5, 1, 0.25] }, ch: [0, 0.5, 1, 0.25] })
    expect(colorString([0.5], 2)).toBe('#7f7f7f')
    expect(colorString([1, 0, 0, 0], 2)).toBe('#00ffff')
  })
})

describe('lines and paint state', () => {
  it('sets width, cap, join, miter limit and dash patterns', () => {
    const d = make().setLineWidth(2).setLineCap('round').setLineJoin('bevel').setLineMiterLimit(2).setLineDashPattern([3, 1], 1)
    d.line(0, 0, 10, 10)
    const c = page(d)
    expect(c).toContain(`${(2 * K).toFixed(3)} w`)
    expect(c).toContain('1 J')
    expect(c).toContain('2 j')
    expect(c).toContain(`${(2 * K).toFixed(3)} M`)
    expect(c).toContain(`[${(3 * K).toFixed(3)} ${(1 * K).toFixed(3)}] ${(1 * K).toFixed(3)} d`)
    expect(d.getLineWidth()).toBeCloseTo(2, 10)
  })

  it('has the jsPDF aliases and the extendable cap/join table', () => {
    const d = make()
    expect(d.setLineDash([1, 2]).setLineDash([]).setMiterLimit(3)).toBe(d)
    expect(d.setLineCap(2).setLineJoin(1).setLineCap('projecting').setLineJoin('miter')).toBe(d)
    d.CapJoinStyles['blunt'] = 2
    d.setLineCap('blunt')
    expect(page(d.line(0, 0, 1, 1))).toContain('2 J')
  })

  it('maps paint styles and the default path operation', () => {
    const d = make()
    expect(['S', 'D', 'F', 'f', 'FD', 'DF', 'B', 'f*', 'B*'].map((s) => d.getStyle(s))).toEqual(['S', 'S', 'f', 'f', 'B', 'B', 'B', 'f*', 'B*'])
    expect(d.getStyle()).toBe('S')
    expect(d.getStyle(null)).toBe('S')
    expect(d.getStyle('zzz')).toBe('S')
    d.setDefaultPathOperation('F*')
    expect(d.getStyle('zzz')).toBe('F*')
    d.setDefaultPathOperation('B').setFillColor(1, 2, 3).rect(0, 0, 5, 5)
    expect(page(d)).toMatch(/re B\n/)
  })

  it('saves and restores: font, size and text colour return; spacing, line height and getters stay', () => {
    const d = make().setFont('courier', 'bold').setFontSize(20).setTextColor(10, 20, 30).setLineWidth(3).setDrawColor(255, 0, 0).setCharSpace(2).setLineHeightFactor(1.5)
    d.saveGraphicsState()
    d.setFont('times', 'italic').setFontSize(10).setTextColor(100, 120, 130).setLineWidth(0.5).setDrawColor(0, 0, 255).setCharSpace(1).setLineHeightFactor(2)
    d.restoreGraphicsState()
    expect([d.getFont().fontName, d.getFont().fontStyle, d.getFontSize(), d.getTextColor()]).toEqual(['courier', 'bold', 20, '#09131e'])
    expect([d.getCharSpace(), d.getLineHeightFactor(), d.getLineWidth(), d.getDrawColor()]).toEqual([1, 2, 0.5, '#0000ff'])
    expect(page(d)).toMatch(/q\n[\s\S]*Q\n/)
  })
})

describe('shapes and paths', () => {
  it('draws every shape with every paint style', () => {
    const d = make().setFillColor(200, 200, 0).setDrawColor(0, 0, 100)
    d.line(1, 1, 2, 2).line(1, 1, 2, 2, 'D')
    d.lines([[1, 0], [0, 1]], 5, 5).lines([[1, 0], [0, 1]], 5, 5, [2, 2], 'F', true)
    d.lines([[1, 1, 2, 2, 3, 3]], 5, 5, undefined, 'FD')
    d.rect(1, 1, 2, 2).rect(1, 1, 2, 2, 'f*').roundedRect(1, 1, 8, 8, 1, 2).roundedRect(1, 1, 8, 8, 1, 1, 'B*')
    d.ellipse(5, 5, 2, 1).circle(5, 5, 2, 'DF').triangle(0, 0, 5, 0, 0, 5).triangle(0, 0, 5, 0, 0, 5, 'F')
    const c = page(d)
    expect(c.match(/ (S|f|B|f\*|B\*)\n/g)?.length).toBe(13)
  })

  it('keeps a shape pending with style null and builds paths from segments', () => {
    const d = make()
    d.rect(1, 1, 5, 5, null).stroke()
    d.moveTo(1, 1).lineTo(5, 1).curveTo(6, 2, 6, 4, 5, 5).close().fill()
    d.moveTo(1, 1).lineTo(5, 5).fillEvenOdd()
    d.moveTo(1, 1).lineTo(5, 5).fillStroke()
    d.moveTo(1, 1).lineTo(5, 5).fillStrokeEvenOdd()
    d.moveTo(1, 1).lineTo(5, 5).discardPath()
    const c = page(d)
    expect(c).toMatch(/re S\n/)
    expect(c).toMatch(/ c h f\n/)
    expect(c).toMatch(/ l f\*\n/)
    expect(c).toMatch(/ l B\n/)
    expect(c).toMatch(/ l B\*\n/)
    expect(c).toMatch(/ l n\n/)
  })

  it('adds path operations from a list without painting, and clips', () => {
    const d = make()
    d.path([{ op: 'm', c: [1, 1] }, { op: 'l', c: [5, 1] }, { op: 'c', c: [6, 2, 6, 4, 5, 5] }, { op: 'h', c: [] }], 'S')
    expect(page(d)).not.toMatch(/ S\n/)
    d.fill()
    d.circle(10, 10, 3, null).clip()
    d.rect(1, 1, 5, 5, null).clipEvenOdd()
    const c = page(d)
    expect(c).toMatch(/ W n\n/)
    expect(c).toMatch(/ W\* n\n/)
    d.rect(1, 1, 5, 5, null)
    expect(d.clip('evenodd')).toBe(d)
  })
})

describe('pages', () => {
  it('adds pages with formats, orientations and sticky orientation', () => {
    const d = make()
    d.addPage('a5', 'l').addPage().addPage([100, 150]).addPage('letter', 'p').addPage('a4', 'L' as never)
    const sizes = Array.from({ length: 6 }, (_, i) => [Math.round(d.getPageWidth(i + 1)), Math.round(d.getPageHeight(i + 1))])
    expect(sizes).toEqual([[210, 297], [210, 148], [210, 148], [150, 100], [216, 279], [210, 297]])
    expect(d.getNumberOfPages()).toBe(6)
    expect(d.internal.getNumberOfPages()).toBe(6)
  })

  it('inserts, moves, deletes and selects pages; bad numbers are ignored as in jsPDF', () => {
    const d = make()
    for (let i = 2; i <= 4; i++) d.addPage()
    for (let i = 1; i <= 4; i++) d.setPage(i).text(`p${i}`, 10, 10)
    d.setPage(0).setPage(9).setPage(1.5)
    expect(d.getCurrentPageInfo().pageNumber).toBe(4)
    d.insertPage(2).text('new', 10, 10)
    expect(d.getCurrentPageInfo().pageNumber).toBe(2)
    expect(contentStreams(bytes(d)).map((c) => /\((\w+)\) Tj/.exec(c)?.[1])).toEqual(['p1', 'new', 'p2', 'p3', 'p4'])
    d.movePage(1, 5)
    expect(contentStreams(bytes(d)).map((c) => /\((\w+)\) Tj/.exec(c)?.[1])).toEqual(['new', 'p2', 'p3', 'p4', 'p1'])
    expect(d.getCurrentPageInfo().pageNumber).toBe(5)
    d.deletePage(99).deletePage(0).deletePage(1.5)
    expect(d.getNumberOfPages()).toBe(5)
    d.setPage(5).deletePage(2)
    expect(d.getNumberOfPages()).toBe(4)
    expect(d.getCurrentPageInfo().pageNumber).toBe(4)
    d.setPage(1).deletePage(4)
    expect(d.getCurrentPageInfo().pageNumber).toBe(1)
  })

  it('reports page information and sizes in document units, and lets them change', () => {
    const d = make({ unit: 'pt', format: [200, 100], orientation: 'l' })
    d.addPage([300, 400], 'p')
    const info = d.getPageInfo(2)
    expect(info.pageNumber).toBe(2)
    expect(info.pageContext.mediaBox).toEqual({ bottomLeftX: 0, bottomLeftY: 0, topRightX: 300, topRightY: 400 })
    expect(d.getCurrentPageInfo().pageNumber).toBe(2)
    expect(d.internal.getPageInfo(1).pageContext.mediaBox.topRightX).toBe(200)
    expect(d.internal.getCurrentPageInfo().pageNumber).toBe(2)
    expect(d.internal.getPageInfoByObjId(info.objId).pageNumber).toBe(2)
    expect([d.getPageWidth(1), d.getPageHeight(1), d.getPageWidth(), d.getPageHeight()]).toEqual([200, 100, 300, 400])
    expect(d.setPageWidth(1, 250).setPageHeight(1, 120).getPageWidth(1)).toBe(250)
    expect(d.getPageHeight(1)).toBe(120)
    d.internal.pageSize.width = 111
    d.internal.pageSize.height = 222
    expect([d.internal.pageSize.width, d.internal.pageSize.height, d.internal.pageSize.getWidth(1), d.internal.pageSize.getHeight(1)]).toEqual([111, 222, 250, 120])
    d.internal.pageSize.setWidth(120)
    d.internal.pageSize.setHeight(130)
    expect(d.getPageWidth()).toBe(120)
    expect(d.getPageHeight()).toBe(130)
  })

  it('keeps line width, stroke colour and fill per page like jsPDF', () => {
    const d = make()
    d.setLineWidth(2).setDrawColor(255, 0, 0).setFillColor(0, 255, 0).setLineCap(1).setLineJoin(1).setLineDashPattern([2, 2], 0).setLineMiterLimit(4)
    d.addPage()
    // A new page inherits width, stroke colour, cap and join (jsPDF re-emits them), not the fill or dash.
    d.rect(1, 1, 5, 5, 'FD')
    d.setPage(1).rect(1, 1, 5, 5, 'FD')
    d.setPage(2).line(1, 1, 5, 5)
    const [p1, p2] = [page(d, 0), page(d, 1)]
    expect(p1).toContain('0 1 0 rg')
    expect(p2).toContain('1 0 0 RG')
    expect(p2).toContain(`${(2 * K).toFixed(3)} w`)
    expect(p2).toContain('1 J')
    expect(p2).not.toContain('0 1 0 rg')
    expect(p2).not.toContain(' d\n')
  })

  it('exposes the content lines per page in internal.pages', () => {
    const d = make().text('x', 1, 1).addPage().rect(1, 1, 1, 1)
    expect(d.internal.pages[0]).toBeNull()
    expect(d.internal.pages).toHaveLength(3)
    expect(d.internal.pages[1]?.some((l) => l.includes('(x) Tj'))).toBe(true)
    expect(d.internal.pages[2]?.some((l) => /re S$/.test(l))).toBe(true)
  })
})

describe('document settings', () => {
  it('writes properties and language, ignoring non-strings and unknown languages', () => {
    const d = make().setProperties({ title: 'T (1)', subject: 'S', author: 'A', keywords: 'k', creator: 'C' })
    d.setDocumentProperties({ title: 5 as never, author: 'B' }).setLanguage('de-DE')
    expect(d.setLanguage('not a language!')).toBe(d)
    const s = latin1(bytes(d))
    expect(s).toContain('/Title(T \\(1\\))')
    expect(s).toContain('/Author(B)')
    expect(s).toContain('/Lang(de-DE)')
  })

  it('replaces the total-page alias at the time of the call, like jsPDF', () => {
    const d = make().text('1 of {n}', 10, 10).addPage().text('2 of {n}', 10, 10)
    d.putTotalPages('{n}').addPage().text('3 of {n}', 10, 10)
    const c = contentStreams(bytes(d))
    expect(c[0]).toContain('(1 of 2)')
    expect(c[1]).toContain('(2 of 2)')
    expect(c[2]).toContain('(3 of {n})')
  })

  it('sets and gets the creation date from a Date, a PDF date string or now', () => {
    const d = make()
    expect(d.getCreationDate('jsDate')).toEqual(FIXED.creationDate)
    expect(d.getCreationDate('jsDate')).not.toBe(FIXED.creationDate)
    expect(d.getCreationDate()).toMatch(/^D:\d{14}[+-]\d\d'\d\d'$/)
    const offset = vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(330)
    expect(d.getCreationDate()).toMatch(/-05'30'$/)
    offset.mockRestore()
    d.setCreationDate(new Date(2020, 5, 15, 13, 14, 15))
    expect(d.getCreationDate()).toMatch(/^D:20200615131415[+-]\d\d'\d\d'$/)
    d.setCreationDate("D:20210102030405+05'30'")
    expect(d.getCreationDate()).toBe("D:20210102030405+05'30'")
    expect((d.getCreationDate('jsDate') as Date).toISOString()).toBe('2021-01-01T21:34:05.000Z')
    d.setCreationDate("D:20210102030405-02'00'")
    expect((d.getCreationDate('jsDate') as Date).toISOString()).toBe('2021-01-02T05:04:05.000Z')
    d.setCreationDate('D:20210102030405Z')
    expect((d.getCreationDate('jsDate') as Date).toISOString()).toBe('2021-01-02T03:04:05.000Z')
    d.setCreationDate('D:20210102030405')
    expect((d.getCreationDate('jsDate') as Date).toISOString()).toBe('2021-01-02T03:04:05.000Z')
    const before = Date.now()
    d.setCreationDate()
    expect((d.getCreationDate('jsDate') as Date).getTime()).toBeGreaterThanOrEqual(before)
    d.setCreationDate(FIXED.creationDate)
    expect(latin1(bytes(d))).toContain('/CreationDate(D:20261130120000Z)')
  })

  it('sets the file id, or draws a random one for invalid values', () => {
    const d = make()
    expect(d.getFileId()).toBe(FIXED.fileId.toUpperCase())
    expect(latin1(bytes(d))).toContain(`/ID[<${FIXED.fileId.toUpperCase()}>`)
    expect(d.setFileId('ABCDEFABCDEFABCDEFABCDEFABCDEFAB').getFileId()).toBe('ABCDEFABCDEFABCDEFABCDEFABCDEFAB')
    expect(d.setFileId('0123456789abcdef0123456789abcdef').getFileId()).toBe('0123456789ABCDEF0123456789ABCDEF')
    const random = d.setFileId().getFileId()
    expect(random).toMatch(/^[0-9A-F]{32}$/)
    expect(random).not.toBe('0123456789ABCDEF0123456789ABCDEF')
    expect(d.setFileId('short').getFileId()).toMatch(/^[0-9A-F]{32}$/)
    expect(new jsPDF().getFileId()).toMatch(/^[0-9A-F]{32}$/)
  })
})

describe('low-level helpers', () => {
  it('formats numbers like jsPDF', () => {
    const d = make()
    expect([d.f2(1.239), d.f2(10), d.f2(0.5), d.f3(1.2349), d.f3(0.5), d.f3(7)]).toEqual(['1.24', '10.', '0.5', '1.235', '0.5', '7.'])
    expect([d.hpf(1.5), d.roundToPrecision(3.14159, 3), d.roundToPrecision(2)]).toEqual(['1.5', '3.142', '2.'])
    expect(d.roundToPrecision(2.6, 0)).toBe('3')
    expect(d.setPrecision(2).roundToPrecision(3.14159)).toBe('3.14')
    expect(d.hpf(1.23456)).toBe('1.23')
    expect(d.scale(10)).toBeCloseTo(10 * K, 10)
    expect(d.getHorizontalCoordinateString(10)).toBe(d.hpf(10 * K))
    expect(d.getVerticalCoordinateString(10)).toBe(d.hpf(841.89 - 10 * K))
    expect(d.internal.getHorizontalCoordinate(10)).toBeCloseTo(10 * K, 10)
    expect(d.internal.getVerticalCoordinate(10)).toBeCloseTo(841.89 - 10 * K, 10)
    expect(d.internal.getCoordinateString(10)).toBe(d.getHorizontalCoordinateString(10))
    expect(d.internal.getVerticalCoordinateString(10)).toBe(d.getVerticalCoordinateString(10))
    expect(d.internal.f2(1.239)).toBe('1.24')
    expect(d.internal.f3(1.2349)).toBe('1.235')
  })

  it('escapes strings: parentheses, backslashes, and UTF-16BE for text beyond Latin-1', () => {
    const d = make()
    expect(d.pdfEscape('a(b)c\\d')).toBe('a\\(b\\)c\\\\d')
    expect(d.pdfEscape('é')).toBe('é')
    expect(d.pdfEscape('€')).toBe('\u00fe\u00ff \u00ac')
    expect(d.internal.pdfEscape('(')).toBe('\\(')
  })

  it('writes comments as real PDF comments (jsPDF writes an invalid # line)', () => {
    expect(page(make().comment('hello\nworld'))).toContain('%hello world\n')
  })

  it('offers the parts of doc.internal it can back', () => {
    const d = make({ hotfixes: ['a_fix'] }).setFontSize(11).setCharSpace(1).setLineWidth(1).setTextColor(255, 0, 0)
    const i = d.internal
    expect([i.getFontSize(), i.getCharSpace(), i.getLineWidth(), i.getTextColor(), i.getLineHeightFactor(), i.getStyle('FD'), i.getPDFVersion()]).toEqual([11, 1, 1, '#ff0000', 1.15, 'B', '1.4'])
    expect(i.getFont().fontName).toBe('helvetica')
    expect(i.getFont('times', 'bold').fontName).toBe('times')
    expect(i.hasHotfix('a_fix')).toBe(true)
    expect(i.hasHotfix('other')).toBe(false)
    i.write('1 0 0 rg', 5)
    i.out('0 0 m')
    i.out('10 10 l S')
    expect(page(d)).toMatch(/1 0 0 rg 5\n0 0 m\n10 10 l S\n/)
    expect(String(i.output())).toMatch(/^%PDF-1\./)
    expect(i.output('arraybuffer')).toBeInstanceOf(ArrayBuffer)
  })
})

describe('output', () => {
  it('returns a binary string, an ArrayBuffer and a Blob', async () => {
    const d = make().text('x', 10, 10)
    const s = d.output()
    expect(s.startsWith('%PDF-1.4\n')).toBe(true)
    expect(s.endsWith('%%EOF\n')).toBe(true)
    expect(s.length).toBe(bytes(d).length)
    expect(Array.from(s.slice(0, 4), (c) => c.charCodeAt(0))).toEqual([37, 80, 68, 70])
    expect(new jsPDF().output().length).toBeGreaterThan(300)
    const blob = d.output('blob')
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBe(bytes(d).length)
    expect(await blob.arrayBuffer()).toEqual(d.output('arraybuffer'))
  })

  it('builds data URIs with the default and a custom file name', () => {
    const d = make().text('x', 10, 10)
    expect(d.output('datauristring')).toMatch(/^data:application\/pdf;filename=generated\.pdf;base64,JVBERi0x/)
    expect(d.output('dataurlstring', 'my file.pdf')).toMatch(/^data:application\/pdf;filename=my%20file\.pdf;base64,/)
    expect(d.output('datauristring', { filename: 'o.pdf' })).toMatch(/;filename=o\.pdf;base64,/)
    expect(d.output('datauristring', {})).toMatch(/;filename=generated\.pdf;/)
  })

  it('returns null for unknown types, like jsPDF', () => {
    expect(make().output('nonsense')).toBeNull()
  })

  it('needs a browser for blob URLs and new windows, with an actionable error', () => {
    const d = make()
    for (const t of ['bloburi', 'bloburl', 'datauri', 'dataurl', 'dataurlnewwindow', 'pdfobjectnewwindow', 'pdfjsnewwindow']) {
      expect(() => d.output(t as 'bloburl'), t).toThrow(expect.objectContaining({ code: 'E_PLATFORM' }))
    }
  })

  it('works with a DOM: blob URLs, new windows and downloads', () => {
    vi.useFakeTimers()
    const win = { opener: {} as unknown }
    const click = vi.fn()
    const anchor = { href: '', download: '', rel: '', style: { display: '' }, click, remove: vi.fn() }
    vi.stubGlobal('document', { createElement: () => anchor, body: { appendChild: vi.fn() } })
    vi.stubGlobal('window', { open: vi.fn(() => win) })
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:mock'), revokeObjectURL: vi.fn() })
    const d = make().text('x', 10, 10)
    expect(d.output('bloburl')).toBe('blob:mock')
    expect(d.output('bloburi')).toBe('blob:mock')
    expect(d.output('dataurlnewwindow')).toBe(win)
    expect(win.opener).toBeNull()
    expect(d.output('save', 'via-output.pdf')).toBe(d)
    expect(anchor.download).toBe('via-output.pdf')
    expect(d.save('plain.pdf')).toBe(d)
    expect(anchor.download).toBe('plain.pdf')
    expect(d.save()).toBe(d)
    expect(anchor.download).toBe('generated.pdf')
    expect(click).toHaveBeenCalledTimes(3)
    return expect(d.save('p.pdf', { returnPromise: true })).resolves.toBeUndefined().finally(() => { vi.runAllTimers(); vi.useRealTimers() })
  })
})

describe('save in Node', () => {
  const dirs: string[] = []
  const tmp = (): string => { const d = mkdtempSync(path.join(tmpdir(), 'jspdf-lite-compat-')); dirs.push(d); return d }
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })

  it('writes the file synchronously, or as a promise with returnPromise', async () => {
    const dir = tmp()
    const d = make().text('saved', 10, 10)
    expect(d.save(path.join(dir, 'a.pdf'))).toBe(d)
    expect(readFileSync(path.join(dir, 'a.pdf')).subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(Buffer.from(readFileSync(path.join(dir, 'a.pdf'))).equals(Buffer.from(bytes(d)))).toBe(true)
    await d.save(path.join(dir, 'b.pdf'), { returnPromise: true })
    expect(Buffer.from(readFileSync(path.join(dir, 'b.pdf'))).equals(Buffer.from(bytes(d)))).toBe(true)
    expect(d.output('save', { filename: path.join(dir, 'c.pdf') })).toBe(d)
    expect(readFileSync(path.join(dir, 'c.pdf')).length).toBe(bytes(d).length)
  })

  it('looks fs up at call time and explains when there is none', () => {
    expect(nodeFs()).toBeDefined()
    expect(nodeFs({})).toBeUndefined()
    expect(nodeFs({ process: {} })).toBeUndefined()
    const fs = { gotten: '' }
    expect(nodeFs({ process: { getBuiltinModule: (id: string) => { fs.gotten = id; return { ok: true } } } })).toEqual({ ok: true })
    expect(fs.gotten).toBe('node:fs')
    const doc = createPdf()
    expect(() => saveDocument(doc, 'x.pdf', false, undefined as never)).not.toThrow()
    const calls: string[] = []
    const fake: NodeFs = { writeFileSync: (p) => { calls.push(p) }, promises: { writeFile: (p) => { calls.push(p); return Promise.resolve() } } }
    expect(saveDocument(doc, 'sync.pdf', false, fake)).toBeUndefined()
    expect(saveDocument(doc, 'async.pdf', true, fake)).toBeInstanceOf(Promise)
    expect(calls).toEqual(['sync.pdf', 'async.pdf'])
  })

  it('throws E_PLATFORM without a DOM or fs', () => {
    const original = (process as { getBuiltinModule?: unknown }).getBuiltinModule
    ;(process as { getBuiltinModule?: unknown }).getBuiltinModule = undefined
    try {
      expect(() => make().save('x.pdf')).toThrow(expect.objectContaining({ code: 'E_PLATFORM', message: expect.stringContaining('process.getBuiltinModule') }))
    } finally {
      ;(process as { getBuiltinModule?: unknown }).getBuiltinModule = original
    }
  })
})

// Error contract: every throw site of the compat class, with its code and the actionable message part.
describe('error contract', () => {
  const d = (): jsPDF => make()
  const cases: [string, () => unknown, PdfErrorCode, string][] = [
    ['unknown unit', () => new jsPDF({ unit: 'furlong' as never }), 'E_UNIT', 'Unknown unit "furlong"'],
    ['unknown format', () => new jsPDF({ format: 'a11' }), 'E_FORMAT', 'Unknown page format "a11"'],
    ['custom format', () => new jsPDF({ format: [0, 10] }), 'E_FORMAT', 'Custom page size must be two positive finite numbers'],
    ['page too large', () => new jsPDF({ unit: 'pt', format: [20000, 10] }), 'E_LIMIT', '14,400pt'],
    ['colour name', () => d().setTextColor('nonsense'), 'E_COLOR', 'Invalid color "nonsense" passed to jsPDF.encodeColorString.'],
    ['colour name length', () => d().setFillColor('x'.repeat(50)), 'E_COLOR', `"${'x'.repeat(32)}"`],
    ['colour bad hex', () => d().setDrawColor('#12'), 'E_COLOR', 'Invalid color "#12"'],
    ['colour arguments', () => d().setTextColor(1, 2 as number, undefined as never, 4), 'E_COLOR', 'expected (gray), (r, g, b), (c, m, y, k) or a string'],
    ['colour channel range', () => d().setFillColor(1, 2, 300), 'E_COLOR', 'between 0 and 255, got 300'],
    ['text type', () => d().text(5 as never, 1, 1), 'E_ARGUMENT', 'Type of text must be string or Array. "5" is not recognized.'],
    ['text coordinates', () => d().text('a', 'x' as never, 1), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.text'],
    ['text NaN', () => d().text('a', 1, NaN), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.text'],
    ['text align', () => d().text('a', 1, 1, { align: 'middle' as never }), 'E_ARGUMENT', 'Unrecognized alignment option, use "left", "center", "right" or "justify".'],
    ['font weight combination', () => d().setFont('helvetica', 'bold', 'normal'), 'E_FONT', 'Invalid Combination of fontweight and fontstyle'],
    ['font weight 400 with bold', () => d().setFont('helvetica', 'bold', 400), 'E_FONT', 'Invalid Combination of fontweight and fontstyle'],
    ['font weight italic with bold', () => d().setFont('helvetica', 'bold', 'italic'), 'E_FONT', 'Invalid Combination of fontweight and fontstyle'],
    ['font weight combination italic', () => d().setFont('helvetica', 'normal', 'italic'), 'E_FONT', 'Invalid Combination of fontweight and fontstyle'],
    ['font size', () => d().setFontSize(0), 'E_NUMBER', 'Font size must be positive'],
    ['char space', () => d().setCharSpace('x' as never), 'E_NUMBER', 'Invalid argument passed to jsPDF.setCharSpace'],
    ['line width', () => d().setLineWidth(-1), 'E_NUMBER', 'Line width must be a non-negative number'],
    ['line cap', () => d().setLineCap('pointy'), 'E_ARGUMENT', "Line cap style of 'pointy' is not recognized. See or extend .CapJoinStyles property for valid styles"],
    ['line join', () => d().setLineJoin(7), 'E_ARGUMENT', "Line join style of '7' is not recognized. See or extend .CapJoinStyles property for valid styles"],
    ['miter limit', () => d().setLineMiterLimit('x' as never), 'E_NUMBER', 'Invalid argument passed to jsPDF.setLineMiterLimit'],
    ['miter limit range', () => d().setLineMiterLimit(0), 'E_NUMBER', 'Miter limit must be ≥ 1'],
    ['dash pattern', () => d().setLineDashPattern('x' as never), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.setLineDash'],
    ['dash phase', () => d().setLineDashPattern([1], 'x' as never), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.setLineDash'],
    ['default path operation', () => d().setDefaultPathOperation('Z'), 'E_ARGUMENT', 'Unknown path operation "Z"'],
    ['line arguments', () => d().line(1, 2, 3, 'x' as never), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.line'],
    ['line style', () => d().line(1, 2, 3, 4, 'Q' as never), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.line'],
    ['line style type', () => d().line(1, 2, 3, 4, 5 as never), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.line'],
    ['lines coordinates', () => d().lines([[1, 1]], 'x' as never, 2), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.lines'],
    ['lines segments', () => d().lines('x' as never, 1, 2), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.lines'],
    ['lines segment size', () => d().lines([[1, 2, 3]], 1, 2), 'E_ARGUMENT', 'Each segment must have 2 (line) or 6 (Bézier) numbers'],
    ['rect', () => d().rect(1, 2, 3, undefined as never), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.rect'],
    ['roundedRect', () => d().roundedRect(1, 2, 3, 4, 5, NaN), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.roundedRect'],
    ['ellipse', () => d().ellipse(1, 2, 3, null as never), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.ellipse'],
    ['circle', () => d().circle(1, 2, Infinity), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.circle'],
    ['triangle', () => d().triangle(1, 2, 3, 4, 5, 'x' as never), 'E_ARGUMENT', 'Invalid arguments passed to jsPDF.triangle'],
    ['path operator', () => d().path([{ op: 'z' as never, c: [] }]), 'E_ARGUMENT', 'Unknown path operator "z"'],
    ['clip without a path', () => d().clip(), 'E_STATE', 'clip() needs a path'],
    ['restore without save', () => d().restoreGraphicsState(), 'E_STATE', 'without a matching saveGraphicsState'],
    ['page width', () => d().setPageWidth(1, 0), 'E_FORMAT', 'Custom page size must be two positive finite numbers'],
    ['page height', () => d().setPageHeight(1, -5), 'E_FORMAT', 'Custom page size must be two positive finite numbers'],
    ['page number', () => d().getPageWidth(5), 'E_PAGE', 'Page 5 does not exist (document has 1 pages)'],
    ['page info', () => d().getPageInfo(0), 'E_PAGE', 'Page 0 does not exist'],
    ['move page', () => d().movePage(1, 4), 'E_PAGE', 'Page 4 does not exist'],
    ['insert page', () => d().insertPage(3), 'E_PAGE', 'Page 3 does not exist'],
    ['delete the only page', () => d().deletePage(1), 'E_PAGE', 'Cannot delete the only page'],
    ['putTotalPages alias', () => d().putTotalPages(''), 'E_ARGUMENT', 'Alias must not be empty'],
    ['creation date type', () => d().setCreationDate(5 as never), 'E_ARGUMENT', 'Invalid argument passed to jsPDF.setCreationDate'],
    ['creation date string', () => d().setCreationDate('yesterday'), 'E_ARGUMENT', 'Invalid argument passed to jsPDF.setCreationDate'],
    ['creation date invalid Date', () => d().setCreationDate(new Date(NaN)), 'E_ARGUMENT', 'Invalid Date'],
    ['f2', () => d().f2('x' as never), 'E_NUMBER', 'Invalid argument passed to jsPDF.f2'],
    ['f3 NaN', () => d().f3(NaN), 'E_NUMBER', 'Invalid argument passed to jsPDF.f3'],
    ['roundToPrecision', () => d().roundToPrecision(undefined as never), 'E_NUMBER', 'Invalid argument passed to jsPDF.roundToPrecision'],
    ['hpf', () => d().hpf(NaN), 'E_NUMBER', 'Invalid argument passed to jsPDF.hpf'],
  ]
  it.each(cases)('%s', (_name, run, code, message) => {
    let error: unknown
    try { run() } catch (e) { error = e }
    expect(error).toBeInstanceOf(PdfError)
    expect((error as PdfError).code).toBe(code)
    expect((error as PdfError).message).toContain(message)
  })
})
