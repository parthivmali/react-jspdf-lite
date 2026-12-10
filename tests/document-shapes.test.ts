import { describe, expect, it } from 'vitest'
import {
  addPage, circle, clip, closePath, createPdf, curveTo, deletePage, ellipse, getNumberOfPages, getPageInfo,
  insertPage, line, lines, lineTo, movePage, moveTo, paint, PdfError, rect, restoreGraphicsState, roundedRect,
  saveGraphicsState, setCreationDate, setDrawColor, setFileId, setFillColor, setLanguage, setLineCap,
  setLineDashPattern, setLineJoin, setLineMiterLimit, setLineWidth, setPage, text, toBytes, triangle,
} from 'jspdf-lite'
import { checkStructure, contentStreams, FIXED, readWithPdfJs } from './helpers/pdf.js'

const streams = (doc: ReturnType<typeof createPdf>): string[] => contentStreams(toBytes(doc))

describe('document options', () => {
  it('validates options', () => {
    expect(() => createPdf({ fileId: 'xyz' })).toThrowError(PdfError)
    expect(() => createPdf({ creationDate: new Date(NaN) })).toThrowError(PdfError)
    const doc = createPdf()
    expect(() => setFileId(doc, 'nothex')).toThrowError(PdfError)
    expect(() => setCreationDate(doc, new Date('x'))).toThrowError(PdfError)
    expect(() => setLanguage(doc, 'en US')).toThrowError(PdfError)
    setFileId(doc, 'ffffffffffffffffffffffffffffffff')
    setCreationDate(doc, new Date(Date.UTC(2000, 0, 1)))
    const s = Buffer.from(toBytes(doc)).toString('latin1')
    expect(s).toContain('/ID[<FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF>')
    expect(s).toContain('D:20000101000000Z')
  })

  it('is deterministic by default: no clock-based date, content-derived file id (§9.1 #11)', () => {
    const make = (t: string): string => {
      const d = createPdf()
      text(d, t, 10, 10)
      return Buffer.from(toBytes(d)).toString('latin1')
    }
    const id = (s: string): string | undefined => /\/ID\[<([0-9A-F]{32})>/.exec(s)?.[1]
    const a = make('same')
    expect(a).toBe(make('same'))
    expect(id(a)).toMatch(/^[0-9A-F]{32}$/)
    expect(id(make('different'))).not.toBe(id(a))
    expect(a).not.toContain('/CreationDate')
  })

  it('uses jsPDF\'s default line width (0.200025 user units)', () => {
    const doc = createPdf({ ...FIXED, unit: 'mm' })
    line(doc, 0, 0, 10, 10)
    expect(streams(doc)[0]).toContain('0.567 w')
    const custom = createPdf({ ...FIXED, unit: 'pt', lineWidth: 2 })
    line(custom, 0, 0, 10, 10)
    expect(streams(custom)[0]).toContain('2 w')
  })
})

describe('pages', () => {
  it('adds, inserts, moves, deletes and selects pages', async () => {
    const doc = createPdf({ ...FIXED, format: 'a4' })
    text(doc, 'one', 10, 10)
    addPage(doc, 'letter', 'landscape')
    text(doc, 'two', 10, 10)
    addPage(doc)
    text(doc, 'three', 10, 10)
    expect(getNumberOfPages(doc)).toBe(3)
    expect(getPageInfo(doc).pageNumber).toBe(3)
    expect(getPageInfo(doc, 2).width).toBeCloseTo(792 / (72 / 25.4), 3)
    expect(getPageInfo(doc, 3).width).toBeCloseTo(792 / (72 / 25.4), 3)

    insertPage(doc, 1)
    text(doc, 'zero', 10, 10)
    expect(getPageInfo(doc).pageNumber).toBe(1)
    movePage(doc, 4, 2)
    expect(getPageInfo(doc).pageNumber).toBe(2)
    setPage(doc, 4)
    text(doc, ' (more)', 30, 10)
    deletePage(doc, 1)
    const r = await readWithPdfJs(toBytes(doc))
    expect(r.pages.map((p) => p.text)).toEqual(['three', 'one', 'two (more)'])
    expect(r.pages[2]?.width).toBe(792)
  })

  it('changes orientation of the current size when only orientation is given', () => {
    const doc = createPdf({ format: 'a5' })
    addPage(doc, undefined, 'landscape')
    const p = getPageInfo(doc)
    expect(p.width).toBeGreaterThan(p.height)
  })

  it('accepts custom page sizes in document units', () => {
    const doc = createPdf({ unit: 'in', format: [8, 4] })
    expect(getPageInfo(doc)).toEqual({ pageNumber: 1, width: 8, height: 4 })
  })

  it('keeps the current page index valid when deleting', () => {
    const doc = createPdf()
    addPage(doc)
    addPage(doc)
    setPage(doc, 1)
    deletePage(doc, 1)
    expect(getPageInfo(doc).pageNumber).toBe(1)
    setPage(doc, 2)
    deletePage(doc, 1)
    expect(getPageInfo(doc).pageNumber).toBe(1)
  })

  it('throws E_PAGE for invalid page numbers and deleting the last page', () => {
    const doc = createPdf()
    for (const n of [0, 2, 1.5, -1]) expect(() => setPage(doc, n)).toThrowError(expect.objectContaining({ code: 'E_PAGE' }))
    expect(() => deletePage(doc, 1)).toThrowError(/only page/)
    expect(() => insertPage(doc, 3)).toThrowError(PdfError)
  })

  it('re-emits graphics state on a page that has not seen it (state follows the document)', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    setDrawColor(doc, '#ff0000')
    line(doc, 0, 0, 1, 1)
    addPage(doc)
    line(doc, 0, 0, 1, 1)
    setPage(doc, 1)
    line(doc, 0, 0, 2, 2)
    const [p1, p2] = streams(doc)
    expect(p1?.match(/1 0 0 RG/g)).toHaveLength(1)
    expect(p2).toContain('1 0 0 RG')
  })
})

describe('shapes', () => {
  it('draws primitives with the right paint operators', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    line(doc, 10, 10, 20, 20)
    rect(doc, 10, 10, 50, 20)
    rect(doc, 10, 10, 50, 20, 'F')
    rect(doc, 10, 10, 50, 20, 'DF')
    rect(doc, 10, 10, 50, 20, 'f*')
    rect(doc, 10, 10, 50, 20, 'B*')
    rect(doc, 10, 10, 50, 20, 'n')
    const c = streams(doc)[0] ?? ''
    expect(c).toContain('10 831.89 m 20 821.89 l S')
    expect(c).toContain('10 831.89 50 -20 re S')
    expect(c).toContain('re f\n')
    expect(c).toContain('re B\n')
    expect(c).toContain('re f*\n')
    expect(c).toContain('re B*\n')
    expect(c).toContain('re n\n')
    expect(() => rect(doc, 0, 0, 1, 1, 'X' as never)).toThrowError(PdfError)
  })

  it('draws circles, ellipses, rounded rectangles, triangles and line sets', async () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    circle(doc, 100, 100, 50, 'FD')
    ellipse(doc, 100, 100, 50, 25)
    roundedRect(doc, 10, 10, 100, 40, 8, 8, 'S')
    roundedRect(doc, 10, 10, 10, 10, 50, 50)
    triangle(doc, 0, 0, 10, 0, 5, 10, 'F')
    lines(doc, [[10, 0], [0, 10], [5, 5, 10, 5, 10, 0]], 50, 50, [2, 2], 'S', true)
    const c = streams(doc)[0] ?? ''
    expect(c.match(/ c /g)?.length).toBeGreaterThanOrEqual(8 + 8 + 1)
    // Start (50,50); scaled ×2: line to (70,50), line to (70,70), Bézier ctrl (80,80) (90,80) end (90,70).
    expect(c).toContain('50 791.89 m 70 791.89 l 70 771.89 l 80 761.89 90 761.89 90 771.89 c h S')
    expect(() => lines(doc, [[1, 2, 3]], 0, 0)).toThrowError(/2 \(line\) or 6/)
    checkStructure(toBytes(doc))
    await readWithPdfJs(toBytes(doc))
  })

  it('builds free paths and paints or clips them', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    paint(doc) // nothing pending: no-op
    moveTo(doc, 0, 0)
    lineTo(doc, 10, 0)
    curveTo(doc, 10, 5, 5, 10, 0, 10)
    closePath(doc)
    paint(doc, 'F')
    saveGraphicsState(doc)
    rect(doc, 0, 0, 100, 100, null)
    clip(doc)
    circle(doc, 50, 50, 10, null)
    clip(doc, true)
    restoreGraphicsState(doc)
    const c = streams(doc)[0] ?? ''
    expect(c).toContain('0 841.89 m 10 841.89 l 10 836.89 5 831.89 0 831.89 c h f')
    expect(c).toContain('re W n')
    expect(c).toMatch(/c W\* n\nQ/)
    expect(() => clip(doc)).toThrowError(expect.objectContaining({ code: 'E_STATE' }))
  })

  it('emits line styles before stroking', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    setLineWidth(doc, 2)
    setLineCap(doc, 'round')
    setLineJoin(doc, 2)
    setLineDashPattern(doc, [3, 1.5], 1)
    setLineMiterLimit(doc, 4)
    setFillColor(doc, { cmyk: [0, 1, 0, 0] })
    rect(doc, 0, 0, 10, 10, 'FD')
    const c = streams(doc)[0] ?? ''
    for (const op of ['2 w', '1 J', '2 j', '[3 1.5] 1 d', '4 M', '0 1 0 0 k']) expect(c).toContain(op)
    setLineDashPattern(doc, [])
    line(doc, 0, 0, 1, 1)
    expect(streams(doc)[0]).toContain('[] 0 d')
    expect(() => setLineCap(doc, 'pointy' as never)).toThrowError(PdfError)
    expect(() => setLineJoin(doc, 5 as never)).toThrowError(PdfError)
    expect(() => setLineWidth(doc, -1)).toThrowError(PdfError)
    expect(() => setLineMiterLimit(doc, 0.5)).toThrowError(PdfError)
    expect(() => setLineDashPattern(doc, [NaN])).toThrowError(PdfError)
  })

  it('restores document settings with the graphics state and rejects unbalanced restores', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    saveGraphicsState(doc)
    setDrawColor(doc, '#00ff00')
    line(doc, 0, 0, 1, 1)
    restoreGraphicsState(doc)
    line(doc, 0, 0, 1, 1)
    const c = streams(doc)[0] ?? ''
    // After Q the page is back to its pre-q state (black, 1pt), and the tracker knows it:
    // the line width is re-emitted but no redundant "0 G" or default cap/join/dash operators are.
    expect(c).toBe('q\n0 1 0 RG\n0.2 w\n0 841.89 m 1 840.89 l S\nQ\n0.2 w\n0 841.89 m 1 840.89 l S\n')
    expect(() => restoreGraphicsState(doc)).toThrowError(expect.objectContaining({ code: 'E_STATE' }))
  })
})
