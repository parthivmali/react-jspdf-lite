// Error contract (§14): every typed error code is thrown by a test, and every throw site's message
// keeps the actionable part users rely on (what was wrong, the offending value, what to do instead).
import { describe, expect, it } from 'vitest'
import {
  addPage, clip, createPdf, deletePage, getTextWidth, lines, PdfError, putTotalPages, rect, restoreGraphicsState,
  setCharSpace, setCreationDate, setFileId, setFont, setFontSize, setLanguage, setLineCap, setLineDashPattern,
  setLineHeightFactor, setLineJoin, setLineMiterLimit, setLineWidth, setPage, setTextColor, splitTextToSize,
  text, type PdfErrorCode, type PdfWarning,
} from 'jspdf-lite'
import { save, toObjectUrl } from 'jspdf-lite/browser'
import { formatSize, pageSize, unitScale } from '../src/lib/core/units.js'
import { name, num, pdfDate } from '../src/lib/pdf/syntax.js'

const doc = (): ReturnType<typeof createPdf> => createPdf()
const cases: [string, () => unknown, PdfErrorCode, string][] = [
  ['colour channel range', () => setTextColor(doc(), [0, 0, 300]), 'E_COLOR', 'between 0 and 255, got 300'],
  ['colour hex format (value echoed, max 32 chars)', () => setTextColor(doc(), 'x'.repeat(40)), 'E_COLOR', `Expected "#rgb" or "#rrggbb", got "${'x'.repeat(32)}"`],
  ['colour array length', () => setTextColor(doc(), [1, 2] as never), 'E_COLOR', 'RGB colours need exactly three channels'],
  ['colour type', () => setTextColor(doc(), {} as never), 'E_COLOR', 'Unsupported colour value'],
  ['unit scale', () => unitScale(-1), 'E_UNIT', 'Custom unit scale must be a positive number, got -1'],
  ['unit name', () => unitScale('furlong' as never), 'E_UNIT', 'Unknown unit "furlong"'],
  ['page format', () => formatSize('a11'), 'E_FORMAT', 'Unknown page format "a11"'],
  ['custom page size', () => pageSize([10, 0], undefined, 1), 'E_FORMAT', 'Custom page size must be two positive finite numbers'],
  ['orientation', () => pageSize('a4', 'sideways' as never, 1), 'E_ARGUMENT', 'Unknown orientation "sideways"'],
  ['page size limit', () => pageSize([14400.5, 10], undefined, 1), 'E_LIMIT', 'Page size exceeds the 14,400pt PDF limit'],
  ['number', () => num(NaN), 'E_NUMBER', 'Expected a finite number, got NaN'],
  ['empty name', () => name(''), 'E_ARGUMENT', 'A PDF name must not be empty'],
  ['non-Latin-1 name', () => name('漢'), 'E_ARGUMENT', 'PDF names must be Latin-1, got U+6f22'],
  ['pdfDate', () => pdfDate(new Date(NaN)), 'E_ARGUMENT', 'Invalid Date'],
  ['fileId option', () => createPdf({ fileId: 'xyz' }), 'E_ARGUMENT', 'fileId must be 32 hex digits'],
  ['creationDate option', () => createPdf({ creationDate: new Date(NaN) }), 'E_ARGUMENT', 'creationDate is an invalid Date'],
  ['missing page', () => setPage(doc(), 5), 'E_PAGE', 'Page 5 does not exist (document has 1 pages)'],
  ['delete only page', () => deletePage(doc(), 1), 'E_PAGE', 'Cannot delete the only page'],
  ['line width', () => setLineWidth(doc(), -1), 'E_NUMBER', 'Line width must be a non-negative number, got -1'],
  ['dash length', () => setLineDashPattern(doc(), [-2]), 'E_NUMBER', 'Dash length must be a non-negative number, got -2'],
  ['dash phase', () => setLineDashPattern(doc(), [1], -3), 'E_NUMBER', 'Dash phase must be a non-negative number, got -3'],
  ['line cap', () => setLineCap(doc(), 'pointy' as never), 'E_ARGUMENT', 'Unknown line cap "pointy"'],
  ['line cap index', () => setLineCap(doc(), 3 as never), 'E_ARGUMENT', 'Unknown line cap "3"'],
  ['line join', () => setLineJoin(doc(), -1 as never), 'E_ARGUMENT', 'Unknown line join "-1"'],
  ['miter limit', () => setLineMiterLimit(doc(), 0.99), 'E_NUMBER', 'Miter limit must be ≥ 1'],
  ['char space', () => setCharSpace(doc(), Infinity), 'E_NUMBER', 'Character spacing must be finite'],
  ['line height factor', () => setLineHeightFactor(doc(), 0), 'E_NUMBER', 'Line height factor must be positive'],
  ['font size', () => setFontSize(doc(), 0), 'E_NUMBER', 'Font size must be positive'],
  ['unbalanced restore', () => restoreGraphicsState(doc()), 'E_STATE', 'restoreGraphicsState called without a matching saveGraphicsState on this page'],
  ['language tag', () => setLanguage(doc(), 'en US'), 'E_ARGUMENT', 'Invalid language tag "en US"'],
  ['setCreationDate', () => setCreationDate(doc(), new Date('nope')), 'E_ARGUMENT', 'Invalid Date'],
  ['setFileId', () => setFileId(doc(), '00'), 'E_ARGUMENT', 'fileId must be 32 hex digits'],
  ['total pages alias', () => putTotalPages(doc(), ''), 'E_ARGUMENT', 'Alias must not be empty'],
  ['paint style', () => rect(doc(), 0, 0, 1, 1, 'X' as never), 'E_ARGUMENT', 'Unknown paint style "X"'],
  ['line segments', () => lines(doc(), [[1]], 0, 0), 'E_ARGUMENT', 'Each segment must have 2 (line) or 6 (Bézier) numbers'],
  ['clip without path', () => clip(doc()), 'E_STATE', 'clip() needs a path: draw a shape with style null or use moveTo/lineTo first'],
  ['maxWidth', () => splitTextToSize(doc(), 'x', 0), 'E_NUMBER', 'maxWidth must be a positive number, got 0'],
  ['horizontal scale', () => text(doc(), 'x', 0, 0, { horizontalScale: -1 }), 'E_NUMBER', 'horizontalScale must be positive'],
  ['baseline', () => text(doc(), 'x', 0, 0, { baseline: 'center' as never }), 'E_ARGUMENT', 'Unknown baseline "center"'],
  ['rendering mode', () => text(doc(), 'x', 0, 0, { renderingMode: 'glow' as never }), 'E_ARGUMENT', 'Unknown rendering mode "glow"'],
  ['unknown font', () => setFont(doc(), 'Comic Sans'), 'E_FONT', 'Unknown font "Comic Sans". Standard fonts: helvetica, times, courier, symbol, zapfdingbats; add others with addFont from jspdf-lite/fonts.'],
  ['font style', () => setFont(doc(), 'times', 'heavy'), 'E_FONT', 'Unknown font style "heavy"'],
  ['save outside a browser', () => save(doc()), 'E_PLATFORM', 'save() needs a browser document. In Node use saveToFile from jspdf-lite/node.'],
  ['object URL outside a browser', () => toObjectUrl(doc()), 'E_PLATFORM', 'toObjectUrl() needs a browser document.'],
  ['finite coordinates', () => addPage(doc(), [NaN, 10]), 'E_FORMAT', 'Custom page size must be two positive finite numbers'],
]

describe('error contract', () => {
  for (const [label, fn, code, message] of cases) {
    it(`${code}: ${label}`, () => {
      let err: unknown
      try { fn() } catch (e) { err = e }
      expect(err).toBeInstanceOf(PdfError)
      const e = err as PdfError
      expect(e.code).toBe(code)
      expect(e.name).toBe('PdfError')
      expect(e.message).toContain(message)
    })
  }

  it('every error code is exercised', () => {
    const codes = new Set(cases.map((c) => c[2]))
    for (const c of ['E_ARGUMENT', 'E_NUMBER', 'E_COLOR', 'E_UNIT', 'E_FORMAT', 'E_PAGE', 'E_FONT', 'E_STATE', 'E_LIMIT', 'E_PLATFORM'] as const) expect(codes).toContain(c)
  })

  it('PdfError keeps the cause', () => {
    const cause = new Error('inner')
    expect(new PdfError('E_IMAGE', 'outer', { cause }).cause).toBe(cause)
  })

  it('unmappable characters produce an actionable warning naming the character, code point and font', () => {
    const warnings: PdfWarning[] = []
    const d = createPdf({ onWarning: (w) => warnings.push(w) })
    setFont(d, 'times', 'italic')
    text(d, 'a漢', 0, 10)
    expect(warnings).toEqual([{ code: 'W_UNMAPPABLE_CHAR', message: '"漢" (U+6F22) is not available in Times-Italic; drawn as "?". Use a TrueType font from jspdf-lite/fonts for Unicode text.' }])
    expect(getTextWidth(d, 'a')).toBeGreaterThan(0)
  })
})
