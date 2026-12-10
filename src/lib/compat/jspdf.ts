// `jspdf-lite/compat`: a jsPDF-shaped class built on the functional API. Behaviour is recorded
// from jsPDF 4.2.1 by running it (clean-room, MASTER_PLAN R3) and checked by tests/differential.test.ts.
// Only members jspdf-lite can back are present; later features (images, tables, fonts…) are absent
// rather than stubbed, so `'addImage' in doc` tells the truth.
import { deflate } from '../codec/deflate.js'
import * as D from '../core/document.js'
import type { DocumentProperties, DrawState, FontStyle, LineCap, LineJoin, Page, PdfDocument } from '../core/document.js'
import { pageSize, unitScale, type Orientation, type PageFormat, type Unit } from '../core/units.js'
import * as S from '../draw/shapes.js'
import type { PaintStyle } from '../draw/shapes.js'
import { PdfError, type PdfWarning } from '../errors.js'
import { toArrayBuffer, toBlob, toBytes, toDataUri } from '../output/build.js'
import { literal } from '../pdf/syntax.js'
import { openInNewWindow, toObjectUrl } from '../platform/browser/save.js'
import * as M from '../text/measure.js'
import * as F from '../text/standard-fonts.js'
import { text as coreText, type RenderingMode, type TextOptions } from '../text/text.js'
import { colorString, parseColor, type ColorArg } from './color.js'
import { saveDocument } from './save.js'

/** Options of the {@link jsPDF} constructor (jsPDF's `jsPDFOptions`). */
export interface jsPDFOptions {
  /** `'portrait'`/`'p'` (default) or `'landscape'`/`'l'`. Also applies to a custom `[w, h]` format. */
  orientation?: 'p' | 'portrait' | 'l' | 'landscape' | undefined
  /** Default `'mm'`. `'px'` follows jsPDF: 96/72 pt per px unless the `px_scaling` hotfix is set (72/96). */
  unit?: 'pt' | 'px' | 'in' | 'mm' | 'cm' | 'ex' | 'em' | 'pc' | undefined
  /** Page format name (default `'a4'`) or `[width, height]` in `unit`. */
  format?: string | readonly number[] | undefined
  /** Compress content streams (FlateDecode). */
  compress?: boolean | undefined
  /** `['FlateEncode']` is the same as `compress: true`. */
  filters?: readonly string[] | undefined
  /** Decimals for {@link jsPDF.hpf} and {@link jsPDF.roundToPrecision}. jspdf-lite always writes 3 decimals. */
  precision?: number | undefined
  /** Like `precision`; `'smart'` means 5 decimals. Default 16. */
  floatPrecision?: number | 'smart' | undefined
  /** Written as `/UserUnit` on every page when not 1. */
  userUnit?: number | undefined
  /** Accepted for compatibility; jspdf-lite always embeds only the fonts that are used. */
  putOnlyUsedFonts?: boolean | undefined
  /** jsPDF hotfixes. `'px_scaling'` makes `px` 0.75pt; others are reported by `internal.hasHotfix` only. */
  hotfixes?: readonly string[] | undefined
  /** jspdf-lite extension: receives warnings (font fallback, unmappable characters). */
  onWarning?: ((warning: PdfWarning) => void) | undefined
}

/** Options of {@link jsPDF.text} (jsPDF's `TextOptionsLight`). */
export interface TextOptionsLight {
  align?: 'left' | 'center' | 'right' | 'justify' | undefined
  /** Which part of the text sits on `y`. jsPDF derives the offset from the line height, not the font. */
  baseline?: 'alphabetic' | 'ideographic' | 'bottom' | 'top' | 'middle' | 'hanging' | undefined
  /** Rotation in degrees. */
  angle?: number | undefined
  /** `1` (default) rotates counter-clockwise, `0` clockwise. */
  rotationDirection?: 0 | 1 | undefined
  charSpace?: number | undefined
  horizontalScale?: number | undefined
  lineHeightFactor?: number | undefined
  maxWidth?: number | undefined
  renderingMode?: RenderingMode | undefined
  /** Accepted for compatibility; only affects Unicode fonts, which arrive with `/fonts`. */
  flags?: { noBOM?: boolean; autoencode?: boolean } | undefined
}

/** A path operation for {@link jsPDF.path}: move, line, curve (absolute coordinates) or close. */
export interface PathOp {
  op: 'm' | 'l' | 'c' | 'h'
  c: readonly number[]
}

/** Paint style for shapes: stroke (`S`/`D`), fill (`F`/`f`), both (`FD`/`DF`/`B`), even-odd (`f*`/`B*`); `null` keeps the path for clip(). */
export type ShapeStyle = 'S' | 'D' | 'F' | 'f' | 'FD' | 'DF' | 'B' | 'f*' | 'B*' | 'n' | null

/** The font description returned by {@link jsPDF.getFont}. */
export interface Font {
  id: string
  postScriptName: string
  fontName: string
  fontStyle: string
  /** `null` for Symbol and ZapfDingbats, as in jsPDF. */
  encoding: string | null
  isStandardFont: boolean
}

/** Page information returned by {@link jsPDF.getPageInfo}. Sizes are in points. */
export interface PageInfo {
  /** The page's object number in the file jspdf-lite writes. */
  objId: number
  pageNumber: number
  pageContext: {
    objId: number
    contentsObjId: number
    userUnit: number
    artBox: null
    bleedBox: null
    cropBox: null
    trimBox: null
    mediaBox: { bottomLeftX: number; bottomLeftY: number; topRightX: number; topRightY: number }
    annotations: unknown[]
  }
}

/** Size of the current page in document units (`doc.internal.pageSize`). */
export interface PageSize {
  width: number
  height: number
  /** Width of page `pageNumber` (default: current page). */
  getWidth(pageNumber?: number): number
  /** Height of page `pageNumber` (default: current page). */
  getHeight(pageNumber?: number): number
  setWidth(value: number): void
  setHeight(value: number): void
}

/** The parts of jsPDF's `doc.internal` that jspdf-lite backs. */
export interface Internal {
  /** Points per document unit. */
  readonly scaleFactor: number
  readonly pageSize: PageSize
  /** Content lines per page; index 0 is `null`, so `length - 1` is the page count (as in jsPDF). */
  readonly pages: (string[] | null)[]
  getNumberOfPages(): number
  getCurrentPageInfo(): PageInfo
  getPageInfo(pageNumber: number): PageInfo
  getPageInfoByObjId(objId: number): PageInfo
  getFont(fontName?: string, fontStyle?: string): Font
  getFontSize(): number
  /** Line height in points. */
  getLineHeight(): number
  getLineHeightFactor(): number
  getCharSpace(): number
  getLineWidth(): number
  getTextColor(): string
  getStyle(style?: string | null): string
  getHorizontalCoordinate(x: number): number
  getVerticalCoordinate(y: number): number
  getCoordinateString(x: number): string
  getVerticalCoordinateString(y: number): string
  f2(n: number): string
  f3(n: number): string
  pdfEscape(text: string): string
  /** Writes raw content-stream operators (joined with spaces) to the current page. */
  write(...parts: (string | number)[]): void
  /** Writes one raw content-stream line to the current page. */
  out(line: string): void
  output(type?: string, options?: string | { filename?: string }): unknown
  getPDFVersion(): string
  hasHotfix(name: string): boolean
}

// Stream-state keys: jsPDF writes these operators into the current page when they are set, so each
// page keeps its own values; a new page starts with the last line width, stroke colour, cap and join
// (jsPDF re-emits those) and PDF defaults for the rest.
type StreamState = Pick<DrawState, 'drawColor' | 'fillColor' | 'lineWidth' | 'lineCap' | 'lineJoin' | 'dash' | 'miterLimit'>
type Carried = Pick<StreamState, 'drawColor' | 'lineWidth' | 'lineCap' | 'lineJoin'>
const pickStream = (s: DrawState): StreamState => ({
  drawColor: s.drawColor, fillColor: s.fillColor, lineWidth: s.lineWidth, lineCap: s.lineCap, lineJoin: s.lineJoin, dash: s.dash, miterLimit: s.miterLimit,
})

const STYLES: readonly FontStyle[] = ['normal', 'bold', 'italic', 'bolditalic']
// jsPDF's font list: lower-case families with style names, and PostScript families with suffixes.
const FONT_LIST: Readonly<Record<string, readonly string[]>> = {
  helvetica: STYLES, Helvetica: ['', 'Bold', 'Oblique', 'BoldOblique'],
  courier: STYLES, Courier: ['', 'Bold', 'Oblique', 'BoldOblique'],
  times: STYLES, Times: ['Roman', 'Bold', 'Italic', 'BoldItalic'],
  zapfdingbats: ['normal'], ZapfDingbats: [''],
  symbol: ['normal'], Symbol: [''],
}
// jsPDF's font ids (F1…F14) in its registration order.
const FONT_IDS = [
  'Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique', 'Courier', 'Courier-Bold', 'Courier-Oblique',
  'Courier-BoldOblique', 'Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic', 'ZapfDingbats', 'Symbol',
]

const STYLE_OF: Readonly<Record<string, string>> = { S: 'S', D: 'S', F: 'f', f: 'f', FD: 'B', DF: 'B', B: 'B', 'f*': 'f*', 'B*': 'B*' }
const SHAPE_STYLES = new Set(['S', 'D', 'F', 'f', 'FD', 'DF', 'B', 'f*', 'B*', 'n'])
const PATH_OPS = new Set(['S', 'D', 'F', 'f', 'FD', 'DF', 'B', 'F*', 'f*', 'B*', 'FD*', 'DF*', 'n'])
const PDF_DATE = /^D:(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(?:([+-])(\d\d)'(\d\d)'?|Z)?$/

const pad = (n: number): string => String(n).padStart(2, '0')
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Converts bytes to a binary (Latin-1) string, as jsPDF's `output()` returns. */
function binaryString(bytes: Uint8Array): string {
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += 8192) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 8192) as unknown as number[]))
  return parts.join('')
}

function randomId(): string {
  let id = ''
  for (let i = 0; i < 32; i++) id += '0123456789ABCDEF'.charAt(Math.floor(Math.random() * 16))
  return id
}

/**
 * A jsPDF-compatible document class. Change `import { jsPDF } from 'jspdf'` to
 * `import { jsPDF } from 'jspdf-lite/compat'`; methods, units and defaults follow jsPDF 4.2.1.
 * Deliberate differences (jsPDF bugs jspdf-lite fixes) are listed in tests/differential.test.ts.
 *
 * @example
 * const doc = new jsPDF({ unit: 'mm', format: 'a4' })
 * doc.setFontSize(20).text('Hello world', 10, 20)
 * doc.save('hello.pdf')
 */
export class jsPDF {
  /** The jsPDF API version this class follows. */
  static get version(): string {
    return '4.2.1'
  }

  /** Page size for a format, like jsPDF's static `getPageSize`. */
  static getPageSize(orientation?: string | jsPDFOptions, unit?: string, format?: string | readonly number[]): { width: number; height: number; unit: string; k: number; orientation: string } {
    const o = typeof orientation === 'object' ? orientation : { orientation, unit, format }
    const doc = new jsPDF(o as jsPDFOptions)
    const info = doc.getCurrentPageInfo().pageContext.mediaBox
    const k = doc.#k
    return { width: info.topRightX / k, height: info.topRightY / k, unit: o.unit ?? 'mm', k, orientation: info.topRightX > info.topRightY ? 'l' : 'p' }
  }

  /** Line cap and join names accepted by setLineCap/setLineJoin. Extendable, as in jsPDF. */
  CapJoinStyles: Record<string, number> = { 0: 0, 1: 1, 2: 2, butt: 0, but: 0, miter: 0, round: 1, rounded: 1, circle: 1, projecting: 2, project: 2, square: 2, bevel: 2 }

  /** jsPDF's low-level `doc.internal`, as far as jspdf-lite backs it. */
  readonly internal: Internal

  readonly #doc: PdfDocument
  readonly #k: number
  readonly #hotfixes: readonly string[]
  readonly #userUnit: number
  readonly #floatPrecision: number
  readonly #pageState = new WeakMap<Page, StreamState>()
  #precision: number | undefined
  #orientation: string
  #format: readonly [number, number]
  #carried: Carried
  #draw: readonly number[] = [0]
  #fill: readonly number[] = [0]
  #textCh: readonly number[] = [0]
  readonly #textStack: (readonly number[])[] = []
  #defaultOp = 'S'
  #creation: Date
  #creationText: string | undefined
  #fileId: string = randomId()

  /**
   * Creates a document with one page. Accepts an options object or jsPDF's positional form
   * `new jsPDF(orientation, unit, format, compress)`.
   */
  constructor(options?: jsPDFOptions | string, unit?: string, format?: string | readonly number[], compress?: boolean) {
    const o: jsPDFOptions = typeof options === 'object' && options !== null ? options : {}
    const orientation = typeof options === 'string' ? options : o.orientation
    const u = o.unit ?? unit ?? 'mm'
    this.#hotfixes = o.hotfixes ?? []
    this.#k = u === 'px' ? (this.#hotfixes.includes('px_scaling') ? 72 / 96 : 96 / 72) : unitScale(u as Unit)
    this.#orientation = String(orientation ?? 'p').toLowerCase()
    this.#precision = o.precision
    this.#floatPrecision = o.floatPrecision === 'smart' ? 5 : o.floatPrecision ?? 16
    this.#userUnit = typeof o.userUnit === 'number' ? Math.abs(o.userUnit) : 1
    this.#creation = new Date()
    const zip = o.compress === true || compress === true || (o.filters ?? []).includes('FlateEncode')
    const f = o.format ?? format ?? 'a4'
    this.#doc = D.createPdf({
      unit: this.#k,
      format: typeof f === 'string' ? f.toLowerCase() as PageFormat : [Number(f[0]), Number(f[1])],
      ...this.#orient(),
      ...(zip ? { compress: (b: Uint8Array) => deflate(b) } : {}),
      ...(o.onWarning ? { onWarning: o.onWarning } : {}),
      creationDate: this.#creation,
      fileId: this.#fileId,
    })
    const first = D.currentPage(this.#doc)
    this.#format = [first.width, first.height]
    this.#carried = pickStream(this.#doc._.state)
    if (this.#userUnit !== 1) {
      const uu = this.#userUnit
      D.useHook(this.#doc, 'compat:userUnit', (ctx) => { for (const e of ctx.pageEntries) e.push(`/UserUnit ${uu}`) })
    }
    this.internal = this.#makeInternal()
  }

  // ---- helpers -----------------------------------------------------------------------------------

  #orient(): { orientation?: Orientation } {
    const c = this.#orientation.charAt(0)
    return c === 'p' || c === 'l' ? { orientation: c } : {}
  }

  /** Runs a page change and swaps the stream state, so each page keeps jsPDF's per-page state. */
  #switchPage(action: () => void): this {
    const s = this.#doc._
    this.#pageState.set(D.currentPage(this.#doc), pickStream(s.state))
    action()
    const page = D.currentPage(this.#doc)
    Object.assign(s.state, this.#pageState.get(page) ?? { ...this.#carried, fillColor: '0 g', dash: '[] 0 d', miterLimit: 10 })
    return this
  }

  #nums(fn: string, values: readonly unknown[]): void {
    if (!values.every(isNum)) throw new PdfError('E_ARGUMENT', `Invalid arguments passed to jsPDF.${fn}`)
  }

  #style(style: unknown, fn: string, fallback: string = this.#defaultOp): PaintStyle {
    if (style === null) return null
    if (style === undefined) return fallback as PaintStyle
    if (typeof style !== 'string' || !SHAPE_STYLES.has(style)) throw new PdfError('E_ARGUMENT', `Invalid arguments passed to jsPDF.${fn}`)
    return this.getStyle(style) as PaintStyle
  }

  #round(n: unknown, digits: number, fn: string): string {
    if (typeof n !== 'number' || Number.isNaN(n)) throw new PdfError('E_NUMBER', `Invalid argument passed to jsPDF.${fn}`)
    const s = n.toFixed(digits)
    return s.includes('.') ? s.replace(/0+$/, '') : s
  }

  #page(n?: number): Page {
    return this.#doc._.pages[n === undefined ? this.#doc._.current : D.getPageInfo(this.#doc, n).pageNumber - 1] as Page
  }

  #capJoin(value: string | number, what: string): number {
    const v = this.CapJoinStyles[value]
    if (v === undefined) throw new PdfError('E_ARGUMENT', `Line ${what} style of '${String(value)}' is not recognized. See or extend .CapJoinStyles property for valid styles`)
    return v
  }

  #makeInternal(): Internal {
    const doc = this.#doc
    const getWidth = (n?: number): number => this.getPageWidth(n)
    const getHeight = (n?: number): number => this.getPageHeight(n)
    const setWidth = (v: number): void => { this.setPageWidth(doc._.current + 1, v) }
    const setHeight = (v: number): void => { this.setPageHeight(doc._.current + 1, v) }
    const size: PageSize = {
      get width() { return getWidth() },
      set width(v: number) { setWidth(v) },
      get height() { return getHeight() },
      set height(v: number) { setHeight(v) },
      getWidth, getHeight, setWidth, setHeight,
    }
    return {
      scaleFactor: this.#k,
      pageSize: size,
      get pages() {
        return [null, ...doc._.pages.map((p) => p.content.join('').split('\n').slice(0, -1))]
      },
      getNumberOfPages: () => this.getNumberOfPages(),
      getCurrentPageInfo: () => this.getCurrentPageInfo(),
      getPageInfo: (n) => this.getPageInfo(n),
      getPageInfoByObjId: (id) => this.getPageInfo(id - 4),
      getFont: (name, style) => this.getFont(name, style),
      getFontSize: () => this.getFontSize(),
      getLineHeight: () => this.getLineHeight(),
      getLineHeightFactor: () => this.getLineHeightFactor(),
      getCharSpace: () => this.getCharSpace(),
      getLineWidth: () => this.getLineWidth(),
      getTextColor: () => this.getTextColor(),
      getStyle: (s) => this.getStyle(s),
      getHorizontalCoordinate: (x) => this.scale(x),
      getVerticalCoordinate: (y) => D.currentPage(doc).height - this.scale(y),
      getCoordinateString: (x) => this.getHorizontalCoordinateString(x),
      getVerticalCoordinateString: (y) => this.getVerticalCoordinateString(y),
      f2: (n) => this.f2(n),
      f3: (n) => this.f3(n),
      pdfEscape: (t) => this.pdfEscape(t),
      write: (...parts) => { D.emit(doc, parts.join(' ')) },
      out: (line) => { D.emit(doc, line) },
      output: (type, options) => (type === undefined ? this.output() : this.output(type, options)),
      getPDFVersion: () => doc._.version,
      hasHotfix: (name) => this.#hotfixes.includes(name),
    }
  }

  // ---- text --------------------------------------------------------------------------------------

  /**
   * Draws text at (`x`, `y`). `text` may contain line breaks or be an array of lines. The legacy
   * form `text(x, y, text)` is accepted too.
   */
  text(text: string | readonly string[], x: number, y: number, options?: TextOptionsLight | null, transform?: unknown): this
  /** @deprecated jsPDF's legacy argument order. */
  text(x: number, y: number, text: string | readonly string[]): this
  text(a: string | readonly string[] | number, b: number, c: number | string | readonly string[], options?: TextOptionsLight | null): this {
    let value: unknown = a
    let x: unknown = b
    let y: unknown = c
    if (typeof a === 'number' && typeof c !== 'number') [value, x, y] = [c, a, b]
    if (typeof value !== 'string' && !Array.isArray(value)) throw new PdfError('E_ARGUMENT', `Type of text must be string or Array. "${String(value)}" is not recognized.`)
    if (!isNum(x) || !isNum(y)) throw new PdfError('E_ARGUMENT', 'Invalid arguments passed to jsPDF.text')
    const o: TextOptionsLight = options !== null && typeof options === 'object' ? options : {}
    if (o.align !== undefined && !['left', 'center', 'right', 'justify'].includes(o.align)) {
      throw new PdfError('E_ARGUMENT', 'Unrecognized alignment option, use "left", "center", "right" or "justify".')
    }
    // jsPDF's baseline offset comes from the font size and the line height, not from font metrics:
    // with d = size × (lineHeightFactor − 1), top moves down by size − d, middle by size/2 − d,
    // hanging by size − 2d, bottom up by d. It is a vertical shift on the page (also for rotated text).
    const st = this.#doc._.state
    const size = st.fontSize
    const d = size * ((o.lineHeightFactor ?? st.lineHeightFactor) - 1)
    const offsets: Record<string, number> = { top: size - d, middle: size / 2 - d, bottom: -d, hanging: size - 2 * d }
    const offset = offsets[o.baseline ?? 'alphabetic'] ?? 0
    const co: TextOptions = {}
    if (o.align !== undefined) co.align = o.align
    if (o.angle !== undefined) co.angle = o.rotationDirection === 0 ? -o.angle : o.angle
    if (o.charSpace !== undefined) co.charSpace = o.charSpace
    if (o.horizontalScale !== undefined) co.horizontalScale = o.horizontalScale
    if (o.lineHeightFactor !== undefined) co.lineHeightFactor = o.lineHeightFactor
    if (o.maxWidth !== undefined) co.maxWidth = o.maxWidth
    if (o.renderingMode !== undefined) co.renderingMode = o.renderingMode
    coreText(this.#doc, value as string | readonly string[], x, y + offset / this.#k, co)
    return this
  }

  /** Selects a font. Without `fontStyle` the current style is kept; unknown fonts fall back to Times (with a warning). */
  setFont(fontName: string, fontStyle?: string, fontWeight?: string | number): this {
    const [family, style] = this.#lookupFont(fontName, fontStyle ?? this.#doc._.state.style, fontWeight)
    F.setFont(this.#doc, family, style)
    return this
  }

  #lookupFont(name: string, style: string, weight: string | number | undefined, warn = true): [string, FontStyle] {
    let st = style
    if (weight !== undefined) {
      if ((style === 'bold' && (weight === 'normal' || weight === 400 || weight === 'italic')) || (style === 'normal' && weight === 'italic')) {
        throw new PdfError('E_FONT', 'Invalid Combination of fontweight and fontstyle')
      }
      const w = weight === 700 ? 'bold' : String(weight)
      if (w === '400' || w === 'normal') st = style === 'italic' ? 'italic' : 'normal'
      else st = w === 'bold' && style === 'normal' ? 'bold' : w + style
    }
    for (const key of [name.toLowerCase(), name]) {
      const i = FONT_LIST[key]?.indexOf(st) ?? -1
      if (i >= 0) return [key.toLowerCase(), STYLES[i] as FontStyle]
    }
    if (warn) this.#doc._.warn({ code: 'W_FONT_FALLBACK', message: `Unable to look up font label for font '${name}', '${st}'. Refer to getFontList() for available fonts.` })
    return ['times', STYLES.includes(st as FontStyle) ? st as FontStyle : 'normal']
  }

  /** The current font (or the font `fontName`/`fontStyle` would select). */
  getFont(fontName?: string, fontStyle?: string): Font {
    const s = this.#doc._.state
    const [family, style] = fontName === undefined ? [s.family, s.style] : this.#lookupFont(fontName, fontStyle ?? s.style, undefined, false)
    const ps = F.resolveFont(this.#doc, family, style).id
    const symbolic = family === 'symbol' || family === 'zapfdingbats'
    return { id: `F${FONT_IDS.indexOf(ps) + 1}`, postScriptName: ps, fontName: family, fontStyle: style, encoding: symbolic ? null : 'WinAnsiEncoding', isStandardFont: true }
  }

  /** Font families and their styles, in jsPDF's shape (lower-case families plus PostScript families). */
  getFontList(): Record<string, string[]> {
    const out: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(FONT_LIST)) out[k] = [...v]
    return out
  }

  /** Sets the font size in points. */
  setFontSize(size: number): this {
    D.setFontSize(this.#doc, Number(size))
    return this
  }

  /** The font size in points. */
  getFontSize(): number {
    return D.getFontSize(this.#doc)
  }

  /** Sets the extra space between characters, in document units. */
  setCharSpace(charSpace: number): this {
    if (!isNum(charSpace)) throw new PdfError('E_NUMBER', 'Invalid argument passed to jsPDF.setCharSpace')
    D.setCharSpace(this.#doc, charSpace)
    return this
  }

  /** The extra space between characters, in document units. */
  getCharSpace(): number {
    return this.#doc._.state.charSpace / this.#k
  }

  /** Sets the line height factor (default 1.15). Invalid values are ignored, as in jsPDF. */
  setLineHeightFactor(value: number): this {
    if (isNum(value) && value > 0) D.setLineHeightFactor(this.#doc, value)
    return this
  }

  /** The line height factor. */
  getLineHeightFactor(): number {
    return this.#doc._.state.lineHeightFactor
  }

  /** The line height (font size × line height factor) in **points**, as in jsPDF. */
  getLineHeight(): number {
    const s = this.#doc._.state
    return s.fontSize * s.lineHeightFactor
  }

  /** Sets the text colour: `(gray)`, `(r, g, b)`, `(c, m, y, k)`, `'#rrggbb'` or a CSS colour name. */
  setTextColor(ch1: ColorArg, ch2?: number, ch3?: number, ch4?: number): this {
    const c = parseColor(ch1, ch2, ch3, ch4)
    D.setTextColor(this.#doc, c.core)
    this.#textCh = c.ch
    return this
  }

  /** The text colour as `#rrggbb`. */
  getTextColor(): string {
    return colorString(this.#textCh, 3)
  }

  /** Width of `text` in document units (current font, size and character spacing). */
  getTextWidth(text: string): number {
    return M.getTextWidth(this.#doc, String(text))
  }

  /** Width and height of `text` in document units. `maxWidth` wraps it first. */
  getTextDimensions(text: string | readonly string[] | number, options: { fontSize?: number; font?: Font; maxWidth?: number } = {}): { w: number; h: number } {
    const mo = this.#measureOptions(options)
    const value = typeof text === 'number' ? String(text) : text
    const lines = options.maxWidth ? M.splitTextToSize(this.#doc, value, options.maxWidth, mo) : typeof value === 'string' ? value.split(/\r\n|\r|\n/) : value
    if (lines.every((l) => l === '')) return { w: 0, h: 0 }
    return M.getTextDimensions(this.#doc, lines, mo)
  }

  #measureOptions(o: { fontSize?: number; font?: Font }): M.MeasureOptions {
    const mo: M.MeasureOptions = {}
    if (o.fontSize !== undefined) mo.fontSize = o.fontSize
    if (o.font !== undefined) {
      mo.font = o.font.fontName
      mo.fontStyle = o.font.fontStyle as FontStyle
    }
    return mo
  }

  /** Splits text into lines no wider than `maxlen` (document units). Long words break between characters. */
  splitTextToSize(text: string | readonly string[] | number, maxlen: number, options: { fontSize?: number; fontName?: string; fontStyle?: string } = {}): string[] {
    const mo: M.MeasureOptions = {}
    if (options.fontSize !== undefined) mo.fontSize = options.fontSize
    if (options.fontName !== undefined) {
      const [family, style] = this.#lookupFont(options.fontName, options.fontStyle ?? this.#doc._.state.style, undefined)
      mo.font = family
      mo.fontStyle = style
    }
    return M.splitTextToSize(this.#doc, typeof text === 'number' ? String(text) : text, maxlen, mo)
  }

  /** Width of `text` in em (font size 1, no character spacing). */
  getStringUnitWidth(text: string, options: { font?: Font } = {}): number {
    return M.measurer(this.#doc, { ...this.#measureOptions(options), fontSize: 1, charSpace: 0 }).measure(text)
  }

  /** Width of every character of `text` in em. */
  getCharWidthsArray(text: string, options: { font?: Font } = {}): number[] {
    const { measure } = M.measurer(this.#doc, { ...this.#measureOptions(options), fontSize: 1, charSpace: 0 })
    const out: number[] = []
    for (let i = 0; i < text.length; i++) out.push(measure(text.charAt(i)))
    return out
  }

  // ---- colours and lines -------------------------------------------------------------------------

  /** Sets the stroke colour: `(gray)`, `(r, g, b)`, `(c, m, y, k)`, `'#rrggbb'` or a CSS colour name. */
  setDrawColor(ch1: ColorArg, ch2?: number, ch3?: number, ch4?: number): this {
    const c = parseColor(ch1, ch2, ch3, ch4)
    D.setDrawColor(this.#doc, c.core)
    this.#draw = c.ch
    this.#carried = { ...this.#carried, drawColor: this.#doc._.state.drawColor }
    return this
  }

  /** The stroke colour as `#rrggbb`. */
  getDrawColor(): string {
    return colorString(this.#draw, 2)
  }

  /** Sets the fill colour: `(gray)`, `(r, g, b)`, `(c, m, y, k)`, `'#rrggbb'` or a CSS colour name. */
  setFillColor(ch1: ColorArg, ch2?: number, ch3?: number, ch4?: number): this {
    const c = parseColor(ch1, ch2, ch3, ch4)
    D.setFillColor(this.#doc, c.core)
    this.#fill = c.ch
    return this
  }

  /** The fill colour as `#rrggbb`. */
  getFillColor(): string {
    return colorString(this.#fill, 2)
  }

  /** Sets the line width in document units. */
  setLineWidth(width: number): this {
    D.setLineWidth(this.#doc, width)
    this.#carried = { ...this.#carried, lineWidth: this.#doc._.state.lineWidth }
    return this
  }

  /** The line width in document units. */
  getLineWidth(): number {
    return this.#carried.lineWidth / this.#k
  }

  /** Sets the line cap: a {@link jsPDF.CapJoinStyles} name or 0–2. */
  setLineCap(style: string | number): this {
    D.setLineCap(this.#doc, this.#capJoin(style, 'cap') as LineCap)
    this.#carried = { ...this.#carried, lineCap: this.#doc._.state.lineCap }
    return this
  }

  /** Sets the line join: a {@link jsPDF.CapJoinStyles} name or 0–2. */
  setLineJoin(style: string | number): this {
    D.setLineJoin(this.#doc, this.#capJoin(style, 'join') as LineJoin)
    this.#carried = { ...this.#carried, lineJoin: this.#doc._.state.lineJoin }
    return this
  }

  /** Sets the miter limit. Like jsPDF, the value is scaled by the unit (it is written as `length × scaleFactor`). */
  setLineMiterLimit(length: number): this {
    if (!isNum(length)) throw new PdfError('E_NUMBER', 'Invalid argument passed to jsPDF.setLineMiterLimit')
    D.setLineMiterLimit(this.#doc, length * this.#k)
    return this
  }

  /** Alias of {@link jsPDF.setLineMiterLimit}. */
  setMiterLimit(length: number): this {
    return this.setLineMiterLimit(length)
  }

  /** Sets a dash pattern in document units; `[]` draws solid lines. */
  setLineDashPattern(dashArray: readonly number[], dashPhase = 0): this {
    if (!Array.isArray(dashArray) || !isNum(dashPhase)) throw new PdfError('E_ARGUMENT', 'Invalid arguments passed to jsPDF.setLineDash')
    D.setLineDashPattern(this.#doc, dashArray, dashPhase)
    return this
  }

  /** Alias of {@link jsPDF.setLineDashPattern}. */
  setLineDash(dashArray: readonly number[], dashPhase?: number): this {
    return this.setLineDashPattern(dashArray, dashPhase)
  }

  /** Maps a paint style to the operator jsPDF writes (`'F'` → `'f'`, `'FD'` → `'B'`, …); unknown styles give the default operation. */
  getStyle(style?: string | null): string {
    return STYLE_OF[style ?? ''] ?? this.#defaultOp
  }

  /** Sets the paint operation used when a shape is drawn without a style (default `'S'`). */
  setDefaultPathOperation(operator: string): this {
    if (!PATH_OPS.has(operator)) throw new PdfError('E_ARGUMENT', `Unknown path operation "${operator}"`)
    this.#defaultOp = operator
    return this
  }

  /** Saves the graphics state (`q`). */
  saveGraphicsState(): this {
    D.saveGraphicsState(this.#doc)
    this.#textStack.push(this.#textCh)
    return this
  }

  /**
   * Restores the graphics state (`Q`). Like jsPDF it brings back the font, font size and text colour,
   * while character spacing, line height factor and the values the colour and line getters report stay
   * as last set (the page's stroke and fill operators are restored by the PDF itself).
   * @throws {PdfError} `E_STATE` without a matching save (jsPDF throws a TypeError).
   */
  restoreGraphicsState(): this {
    const s = this.#doc._
    const keep = { charSpace: s.state.charSpace, lineHeightFactor: s.state.lineHeightFactor }
    D.restoreGraphicsState(this.#doc)
    Object.assign(s.state, keep)
    this.#textCh = this.#textStack.pop() as readonly number[]
    return this
  }

  // ---- shapes and paths --------------------------------------------------------------------------

  /** Draws a line. */
  line(x1: number, y1: number, x2: number, y2: number, style?: ShapeStyle): this {
    this.#nums('line', [x1, y1, x2, y2])
    S.line(this.#doc, x1, y1, x2, y2, this.#style(style, 'line', 'S'))
    return this
  }

  /** Draws connected segments relative to (`x`, `y`): `[dx, dy]` lines or `[c1x, c1y, c2x, c2y, dx, dy]` curves. */
  lines(lines: readonly (readonly number[])[], x: number, y: number, scale?: readonly [number, number], style?: ShapeStyle, closed?: boolean): this {
    this.#nums('lines', [x, y])
    if (!Array.isArray(lines)) throw new PdfError('E_ARGUMENT', 'Invalid arguments passed to jsPDF.lines')
    S.lines(this.#doc, lines, x, y, scale ?? [1, 1], this.#style(style, 'lines'), closed === true)
    return this
  }

  /** Draws a rectangle with its top-left corner at (`x`, `y`). */
  rect(x: number, y: number, w: number, h: number, style?: ShapeStyle): this {
    this.#nums('rect', [x, y, w, h])
    S.rect(this.#doc, x, y, w, h, this.#style(style, 'rect'))
    return this
  }

  /** Draws a rectangle with rounded corners. */
  roundedRect(x: number, y: number, w: number, h: number, rx: number, ry: number, style?: ShapeStyle): this {
    this.#nums('roundedRect', [x, y, w, h, rx, ry])
    S.roundedRect(this.#doc, x, y, w, h, rx, ry, this.#style(style, 'roundedRect'))
    return this
  }

  /** Draws an ellipse centred at (`x`, `y`). */
  ellipse(x: number, y: number, rx: number, ry: number, style?: ShapeStyle): this {
    this.#nums('ellipse', [x, y, rx, ry])
    S.ellipse(this.#doc, x, y, rx, ry, this.#style(style, 'ellipse'))
    return this
  }

  /** Draws a circle centred at (`x`, `y`). */
  circle(x: number, y: number, r: number, style?: ShapeStyle): this {
    this.#nums('circle', [x, y, r])
    S.circle(this.#doc, x, y, r, this.#style(style, 'circle'))
    return this
  }

  /** Draws a triangle. */
  triangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, style?: ShapeStyle): this {
    this.#nums('triangle', [x1, y1, x2, y2, x3, y3])
    S.triangle(this.#doc, x1, y1, x2, y2, x3, y3, this.#style(style, 'triangle'))
    return this
  }

  /** Starts a sub-path. */
  moveTo(x: number, y: number): this {
    S.moveTo(this.#doc, x, y)
    return this
  }

  /** Adds a straight segment. */
  lineTo(x: number, y: number): this {
    S.lineTo(this.#doc, x, y)
    return this
  }

  /** Adds a cubic Bézier segment. */
  curveTo(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): this {
    S.curveTo(this.#doc, x1, y1, x2, y2, x3, y3)
    return this
  }

  /** Closes the current sub-path. */
  close(): this {
    S.closePath(this.#doc)
    return this
  }

  /**
   * Adds path operations (absolute coordinates) to the pending path. Like jsPDF, nothing is painted:
   * follow with stroke(), fill(), clip()…
   */
  path(lines: readonly PathOp[], style?: ShapeStyle): this {
    void style
    for (const { op, c } of lines) {
      if (op === 'm') S.moveTo(this.#doc, c[0] as number, c[1] as number)
      else if (op === 'l') S.lineTo(this.#doc, c[0] as number, c[1] as number)
      else if (op === 'c') S.curveTo(this.#doc, c[0] as number, c[1] as number, c[2] as number, c[3] as number, c[4] as number, c[5] as number)
      else if (op === 'h') S.closePath(this.#doc)
      else throw new PdfError('E_ARGUMENT', `Unknown path operator "${String(op)}"`)
    }
    return this
  }

  /** Strokes the pending path. */
  stroke(): this {
    S.paint(this.#doc, 'S')
    return this
  }

  /** Fills the pending path (non-zero winding). */
  fill(): this {
    S.paint(this.#doc, 'f')
    return this
  }

  /** Fills the pending path (even-odd rule). */
  fillEvenOdd(): this {
    S.paint(this.#doc, 'f*')
    return this
  }

  /** Fills, then strokes the pending path. */
  fillStroke(): this {
    S.paint(this.#doc, 'B')
    return this
  }

  /** Fills (even-odd), then strokes the pending path. */
  fillStrokeEvenOdd(): this {
    S.paint(this.#doc, 'B*')
    return this
  }

  /** Ends the pending path without painting it. */
  discardPath(): this {
    S.paint(this.#doc, 'n')
    return this
  }

  /** Intersects the clipping area with the pending path (`rule` `'evenodd'` for the even-odd rule). */
  clip(rule?: 'evenodd'): this {
    S.clip(this.#doc, rule === 'evenodd')
    return this
  }

  /** Intersects the clipping area with the pending path using the even-odd rule. */
  clipEvenOdd(): this {
    return this.clip('evenodd')
  }

  // ---- pages ---------------------------------------------------------------------------------------

  /**
   * Adds a page and makes it current. Without a format the last page format is reused; an
   * orientation, once given, applies to later pages too (as in jsPDF).
   */
  addPage(format?: string | readonly number[], orientation?: 'p' | 'portrait' | 'l' | 'landscape'): this {
    const [size, o] = this.#pageArgs(format, orientation)
    return this.#switchPage(() => D.addPage(this.#doc, size, o))
  }

  /** Resolves jsPDF's page arguments to a size in document units and the (sticky) orientation. */
  #pageArgs(format: unknown, orientation: string | undefined): [readonly [number, number], Orientation | undefined] {
    // jsPDF reads the addPage orientation case-sensitively ('L' is ignored), unlike the constructor's.
    if (orientation) this.#orientation = orientation
    const k = this.#k
    const size: [number, number] = typeof format === 'string' ? pageSize(format, undefined, 1)
      : Array.isArray(format) ? [Number(format[0]) * k, Number(format[1]) * k] : [this.#format[0], this.#format[1]]
    const o = this.#orient().orientation
    this.#format = pageSize([size[0] / k, size[1] / k], o, k)
    return [[this.#format[0] / k, this.#format[1] / k], o]
  }

  /** Inserts a page before page `beforePage` and makes it current. */
  insertPage(beforePage: number): this {
    const [size, o] = this.#pageArgs(undefined, undefined)
    return this.#switchPage(() => D.insertPage(this.#doc, beforePage, size, o))
  }

  /** Deletes page `n`. Out-of-range numbers are ignored; the current page number is kept when possible. */
  deletePage(targetPage: number): this {
    const n = D.getNumberOfPages(this.#doc)
    if (!Number.isInteger(targetPage) || targetPage < 1 || targetPage > n) return this
    const current = this.#doc._.current + 1
    return this.#switchPage(() => {
      D.deletePage(this.#doc, targetPage)
      D.setPage(this.#doc, Math.min(current, n - 1))
    })
  }

  /** Moves page `targetPage` to position `beforePage`; the moved page becomes current. */
  movePage(targetPage: number, beforePage: number): this {
    return this.#switchPage(() => D.movePage(this.#doc, targetPage, beforePage))
  }

  /** Makes page `n` current. Out-of-range numbers are ignored, as in jsPDF. */
  setPage(n: number): this {
    if (!Number.isInteger(n) || n < 1 || n > D.getNumberOfPages(this.#doc)) return this
    return this.#switchPage(() => D.setPage(this.#doc, n))
  }

  /** Number of pages. */
  getNumberOfPages(): number {
    return D.getNumberOfPages(this.#doc)
  }

  /** Information about page `pageNumber`. */
  getPageInfo(pageNumber: number): PageInfo {
    const info = D.getPageInfo(this.#doc, pageNumber)
    const objId = info.pageNumber + 4
    const p = this.#page(pageNumber)
    return {
      objId,
      pageNumber: info.pageNumber,
      pageContext: {
        objId, contentsObjId: 0, userUnit: this.#userUnit, artBox: null, bleedBox: null, cropBox: null, trimBox: null,
        mediaBox: { bottomLeftX: 0, bottomLeftY: 0, topRightX: p.width, topRightY: p.height }, annotations: [],
      },
    }
  }

  /** Information about the current page. */
  getCurrentPageInfo(): PageInfo {
    return this.getPageInfo(this.#doc._.current + 1)
  }

  /** Width of page `pageNumber` (default: current) in document units. */
  getPageWidth(pageNumber?: number): number {
    return this.#page(pageNumber).width / this.#k
  }

  /** Height of page `pageNumber` (default: current) in document units. */
  getPageHeight(pageNumber?: number): number {
    return this.#page(pageNumber).height / this.#k
  }

  /** Changes the width of page `pageNumber` (document units). Content already drawn keeps its position. */
  setPageWidth(pageNumber: number, value: number): this {
    this.#page(pageNumber).width = pageSize([value, 1], undefined, this.#k)[0]
    return this
  }

  /** Changes the height of page `pageNumber` (document units). Content already drawn keeps its distance from the bottom. */
  setPageHeight(pageNumber: number, value: number): this {
    this.#page(pageNumber).height = pageSize([1, value], undefined, this.#k)[1]
    return this
  }

  // ---- document ------------------------------------------------------------------------------------

  /** Sets document properties (title, subject, author, keywords, creator). */
  setDocumentProperties(properties: DocumentProperties): this {
    const p: DocumentProperties = {}
    for (const key of ['title', 'subject', 'author', 'keywords', 'creator'] as const) {
      const v: unknown = properties[key]
      if (typeof v === 'string') p[key] = v
    }
    D.setDocumentProperties(this.#doc, p)
    return this
  }

  /** Alias of {@link jsPDF.setDocumentProperties}. */
  setProperties(properties: DocumentProperties): this {
    return this.setDocumentProperties(properties)
  }

  /** Sets the document language, e.g. `'en-US'`. Invalid tags are ignored, as in jsPDF. */
  setLanguage(langCode: string): this {
    try {
      D.setLanguage(this.#doc, langCode)
    } catch {
      // jsPDF silently ignores language codes it does not know.
    }
    return this
  }

  /**
   * Replaces `pageExpression` in the text of every page with the current page count. Like jsPDF it
   * replaces now, so pages added later are not counted.
   */
  putTotalPages(pageExpression: string): this {
    if (pageExpression === '') throw new PdfError('E_ARGUMENT', 'Alias must not be empty')
    const token = literal(pageExpression).slice(1, -1)
    const total = String(D.getNumberOfPages(this.#doc))
    for (const page of this.#doc._.pages) {
      const c = page.content
      for (let i = 0; i < c.length; i++) c[i] = (c[i] as string).split(token).join(total)
    }
    return this
  }

  /**
   * Sets the creation date: a `Date`, a PDF date string (`D:YYYYMMDDHHmmss+HH'mm'`), or now when omitted.
   * @throws {PdfError} `E_ARGUMENT` for other values.
   */
  setCreationDate(date?: Date | string): this {
    let d: Date
    let textValue: string | undefined
    if (date === undefined) d = new Date()
    else if (date instanceof Date) d = date
    else {
      const m = typeof date === 'string' ? PDF_DATE.exec(date) : null
      if (!m) throw new PdfError('E_ARGUMENT', 'Invalid argument passed to jsPDF.setCreationDate')
      const n = (i: number): number => Number(m[i])
      const offset = m[7] === undefined ? 0 : (m[7] === '-' ? -1 : 1) * (n(8) * 60 + n(9))
      d = new Date(Date.UTC(n(1), n(2) - 1, n(3), n(4), n(5), n(6)) - offset * 60_000)
      textValue = date
    }
    D.setCreationDate(this.#doc, d)
    this.#creation = d
    this.#creationText = textValue
    return this
  }

  /** The creation date: a PDF date string in local time (default) or a `Date` with `type` `'jsDate'`. */
  getCreationDate(type?: 'jsDate' | string): string | Date {
    if (type === 'jsDate') return new Date(this.#creation.getTime())
    if (this.#creationText !== undefined) return this.#creationText
    const d = this.#creation
    const tz = -d.getTimezoneOffset()
    // jsPDF writes '-' for a zero offset too (UTC gives -00'00'), so '+' only for east of UTC.
    const sign = tz > 0 ? '+' : '-'
    const a = Math.abs(tz)
    return `D:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${sign}${pad(Math.floor(a / 60))}'${pad(a % 60)}'`
  }

  /** Sets the file identifier (32 hex digits); anything else generates a random one, as in jsPDF. */
  setFileId(value?: string): this {
    this.#fileId = typeof value === 'string' && /^[0-9a-f]{32}$/i.test(value) ? value.toUpperCase() : randomId()
    D.setFileId(this.#doc, this.#fileId)
    return this
  }

  /** The file identifier (32 upper-case hex digits). */
  getFileId(): string {
    return this.#fileId
  }

  // ---- low-level helpers ---------------------------------------------------------------------------

  /** Formats a number with up to 2 decimals, the way jsPDF writes it (`1` → `'1.'`). */
  f2(number: number): string {
    return this.#round(number, 2, 'f2')
  }

  /** Formats a number with up to 3 decimals, the way jsPDF writes it. */
  f3(number: number): string {
    return this.#round(number, 3, 'f3')
  }

  /** Formats a number with `precision` (or the document's precision) decimals. */
  roundToPrecision(number: number, precision?: number): string {
    return this.#round(number, precision ?? this.#precision ?? 16, 'roundToPrecision')
  }

  /** Formats a number with the document's float precision (16 decimals by default). */
  hpf(number: number): string {
    return this.#round(number, this.#precision ?? this.#floatPrecision, 'hpf')
  }

  /** Sets the precision used by {@link jsPDF.hpf} and {@link jsPDF.roundToPrecision}. */
  setPrecision(value: number): this {
    this.#precision = value
    return this
  }

  /** Converts document units to points. */
  scale(number: number): number {
    return number * this.#k
  }

  /** `x` in points, formatted like jsPDF. */
  getHorizontalCoordinateString(value: number): string {
    return this.hpf(this.scale(value))
  }

  /** `y` converted to PDF space (from the bottom of the current page) in points, formatted like jsPDF. */
  getVerticalCoordinateString(value: number): string {
    return this.hpf(D.currentPage(this.#doc).height - this.scale(value))
  }

  /** Escapes `(`, `)` and `\` for a PDF literal string; text outside Latin-1 becomes UTF-16BE with a BOM. */
  pdfEscape(text: string): string {
    let s = text
    if (Array.prototype.some.call(s, (c: string) => c.charCodeAt(0) > 0xff)) {
      let u = String.fromCharCode(0xfe, 0xff)
      for (let i = 0; i < s.length; i++) u += String.fromCharCode(s.charCodeAt(i) >> 8, s.charCodeAt(i) & 255)
      s = u
    }
    return s.replace(/[\\()]/g, (c) => '\\' + c)
  }

  /** Writes a PDF comment line (`%text`) into the current page. jsPDF writes an invalid `#` line instead. */
  comment(text: string): this {
    D.emit(this.#doc, '%' + text.replace(/[\r\n]/g, ' '))
    return this
  }

  // ---- output ----------------------------------------------------------------------------------------

  /** The PDF file as a binary string. */
  output(): string
  output(type: 'arraybuffer'): ArrayBuffer
  output(type: 'blob'): Blob
  /** A `blob:` URL (browsers). */
  output(type: 'bloburi' | 'bloburl'): string
  /** A `data:application/pdf;filename=…;base64,…` URI (default filename `generated.pdf`). */
  output(type: 'datauristring' | 'dataurlstring', options?: string | { filename?: string }): string
  /**
   * Opens the PDF in a new browser window through a `blob:` URL and returns the window. No HTML is
   * written into the window (GHSA-wfv2); `datauri`/`dataurl` also open a new window instead of
   * replacing the current page.
   */
  output(type: 'datauri' | 'dataurl' | 'dataurlnewwindow' | 'pdfobjectnewwindow' | 'pdfjsnewwindow', options?: string | { filename?: string }): Window | null
  /** `'save'` saves like {@link jsPDF.save}; unknown types return `null`, as in jsPDF. */
  output(type: string, options?: string | { filename?: string }): unknown
  output(type?: string, options?: string | { filename?: string }): unknown {
    const filename = typeof options === 'string' ? options : options?.filename
    switch (type) {
      case undefined: return binaryString(toBytes(this.#doc))
      case 'arraybuffer': return toArrayBuffer(this.#doc)
      case 'blob': return toBlob(this.#doc)
      case 'bloburi': case 'bloburl': return toObjectUrl(this.#doc)
      case 'datauristring': case 'dataurlstring': return toDataUri(this.#doc, filename ?? 'generated.pdf')
      case 'datauri': case 'dataurl': case 'dataurlnewwindow': case 'pdfobjectnewwindow': case 'pdfjsnewwindow':
        return openInNewWindow(this.#doc)
      case 'save': return this.save(filename)
      default: return null
    }
  }

  /**
   * Saves the PDF: a download in browsers, a file write in Node, Deno and Bun.
   * @param filename default `'generated.pdf'`.
   */
  save(filename: string | undefined, options: { returnPromise: true }): Promise<void>
  save(filename?: string, options?: { returnPromise?: boolean }): this
  save(filename = 'generated.pdf', options: { returnPromise?: boolean } = {}): this | Promise<void> {
    const r = saveDocument(this.#doc, filename, options.returnPromise === true)
    return r ?? this
  }
}
