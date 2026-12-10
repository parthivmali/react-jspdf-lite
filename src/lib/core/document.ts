import { PdfError, type PdfWarning } from '../errors.js'
import { num } from '../pdf/syntax.js'
import type { Compressor, PdfWriter } from '../pdf/writer.js'
import { colorOp, type Color } from './color.js'
import { pageSize, unitScale, type Orientation, type PageFormat, type Unit } from './units.js'

/** A font that can draw text. Standard-14 fonts are built in; custom TrueType fonts come from `/fonts`. */
export interface FontFace {
  /** Unique id used to share one font resource, e.g. `Helvetica-Bold`. */
  readonly id: string
  /** Ascender, descender (negative) and cap height in 1/1000 em. */
  readonly ascent: number
  readonly descent: number
  readonly capHeight: number
  /** Advance width of `text` in 1/1000 em (no character spacing). */
  width(text: string): number
  /** Encodes `text` as a content-stream string token: `(…)` or `<…>`. */
  encode(text: string, warn: (w: PdfWarning) => void): string
  /** Writes the font object(s) during output and returns the font dictionary's object number. */
  write(ctx: OutputContext): number
}

/** A named resource (font, image, graphics state…) written once and shared by all pages. */
export interface Resource {
  readonly category: 'Font' | 'XObject' | 'ExtGState' | 'Pattern' | 'Shading' | 'ColorSpace'
  readonly name: string
  write(ctx: OutputContext): number
}

/** Passed to output hooks so feature modules can add objects and dictionary entries. */
export interface OutputContext {
  readonly w: PdfWriter
  readonly doc: PdfDocument
  /** Object numbers of the page dictionaries, in page order. */
  readonly pageRefs: readonly number[]
  /** Extra entries for the document catalog, e.g. `/Outlines 12 0 R`. */
  readonly catalog: string[]
  /** Extra entries per page dictionary, e.g. `/Annots [...]`. */
  readonly pageEntries: string[][]
  /** Extra trailer entries, e.g. `/Encrypt 9 0 R`. */
  readonly trailer: string[]
  /** The file identifier (32 hex digits) written to the trailer; encryption derives keys from it. */
  readonly fileId: string
  /** Serializes a text string that belongs to object `objNum` (encryption-aware). */
  str(objNum: number, value: string): string
  /** Transforms a stream's bytes that belong to object `objNum` (encryption-aware). */
  bytes(objNum: number, data: Uint8Array): Uint8Array
}

/** A hook run while the file is assembled. Feature modules register one per document. */
export type OutputHook = (ctx: OutputContext) => void

/** One page. Sizes are in points. */
export interface Page {
  width: number
  height: number
  /** Content-stream chunks (byte strings); older chunks are merged into flat blocks ({@link pushContent}). */
  readonly content: string[]
  /** Index of the first chunk not yet merged into a block. */
  merged: number
  /** Last emitted value per graphics-state key on this page. */
  gs: Record<string, string>
  readonly stack: Record<string, string>[]
  /** Path segments waiting for paint() or clip(). */
  readonly path: string[]
}

/** Current drawing settings. Lengths are in points. */
export interface DrawState {
  family: string
  style: FontStyle
  fontSize: number
  textColor: string
  drawColor: string
  fillColor: string
  lineWidth: number
  lineCap: string
  lineJoin: string
  dash: string
  miterLimit: number
  charSpace: number
  lineHeightFactor: number
}

/** Font style names accepted by `setFont`. */
export type FontStyle = 'normal' | 'bold' | 'italic' | 'bolditalic'

/** Document metadata written to the Info dictionary. */
export interface DocumentProperties {
  title?: string
  subject?: string
  author?: string
  keywords?: string
  creator?: string
}

/** Internal state of a document. Treat as private: use the exported functions instead. */
export interface DocState {
  readonly k: number
  readonly pages: Page[]
  current: number
  state: DrawState
  readonly stateStack: DrawState[]
  readonly fonts: Map<string, Map<string, FontFace>>
  readonly resources: Map<string, Resource>
  readonly hooks: Map<string, OutputHook>
  readonly ext: Map<string, unknown>
  readonly compress: Compressor | undefined
  readonly warn: (w: PdfWarning) => void
  props: DocumentProperties
  language: string | undefined
  creationDate: Date | undefined
  fileId: string | undefined
  totalPagesAlias: string | undefined
  version: string
}

/** A PDF document under construction. Create one with {@link createPdf}. */
export interface PdfDocument {
  /** @internal Implementation state. Not part of the public API. */
  readonly _: DocState
}

/** Options for {@link createPdf}. */
export interface CreatePdfOptions {
  /** Unit for every coordinate and length. Default `'mm'`. `px` is the CSS pixel (0.75pt). */
  unit?: Unit
  /** First page format. Default `'a4'`. A `[width, height]` array is in `unit`. */
  format?: PageFormat | readonly [number, number]
  /** First page orientation. Default: the format's own orientation. */
  orientation?: Orientation
  /**
   * Compress page content with FlateDecode. Pass `deflate` from `jspdf-lite/compress`, or any
   * zlib compressor such as `(b) => zlib.deflateSync(b)` in Node. Default: no compression.
   */
  compress?: Compressor
  /** Creation date written to the document info. Default: none, so output is reproducible. */
  creationDate?: Date
  /** File identifier as 32 hex digits. Default: a hash of the document content (deterministic). */
  fileId?: string
  /** Called for recoverable problems, e.g. a character the current font cannot show. */
  onWarning?: (warning: PdfWarning) => void
  /** Initial line width in `unit`. Default 0.200025 (jsPDF's default). */
  lineWidth?: number
}

/**
 * Creates an empty document with one page.
 *
 * @example
 * const doc = createPdf({ format: 'a4', unit: 'mm' })
 * text(doc, 'Hello world', 10, 20)
 * const bytes = toBytes(doc)
 */
export function createPdf(options: CreatePdfOptions = {}): PdfDocument {
  const k = unitScale(options.unit ?? 'mm')
  const fileId = options.fileId
  if (fileId !== undefined && !/^[0-9a-f]{32}$/i.test(fileId)) throw new PdfError('E_ARGUMENT', 'fileId must be 32 hex digits')
  const date = options.creationDate
  if (date !== undefined && Number.isNaN(date.getTime())) throw new PdfError('E_ARGUMENT', 'creationDate is an invalid Date')
  const lineWidth = (options.lineWidth ?? 0.200025) * k
  const doc: PdfDocument = {
    _: {
      k,
      pages: [],
      current: 0,
      state: {
        family: 'helvetica', style: 'normal', fontSize: 16,
        textColor: '0 g', drawColor: '0 G', fillColor: '0 g',
        lineWidth, lineCap: '0 J', lineJoin: '0 j', dash: '[] 0 d', miterLimit: 10,
        charSpace: 0, lineHeightFactor: 1.15,
      },
      stateStack: [],
      fonts: new Map(),
      resources: new Map(),
      hooks: new Map(),
      ext: new Map(),
      compress: options.compress,
      warn: options.onWarning ?? (() => undefined),
      props: {},
      language: undefined,
      creationDate: date,
      fileId: fileId?.toUpperCase(),
      totalPagesAlias: undefined,
      version: '1.4',
    },
  }
  addPage(doc, options.format ?? 'a4', options.orientation)
  return doc
}

// Graphics state at the start of every content stream (ISO 32000-1 Table 52), so operators that
// would only restate a default are never written.
const PDF_DEFAULTS: Readonly<Record<string, string>> = {
  stroke: '0 G', fill: '0 g', w: '1 w', J: '0 J', j: '0 j', d: '[] 0 d', M: '10 M', Tc: '0 Tc', Tz: '100 Tz', Tr: '0 Tr',
}

function newPage(doc: PdfDocument, format: PageFormat | string | readonly [number, number] | undefined, orientation: Orientation | undefined): Page {
  const s = doc._
  let size: [number, number]
  if (format === undefined) {
    // Reuse the current page size (createPdf always passes a format, so a current page exists here).
    const prev = s.pages[s.current] as Page
    size = orientation === undefined ? [prev.width, prev.height] : pageSize([prev.width / s.k, prev.height / s.k], orientation, s.k)
  } else {
    size = pageSize(format, orientation, s.k)
  }
  return { width: size[0], height: size[1], content: [], merged: 0, gs: { ...PDF_DEFAULTS }, stack: [], path: [] }
}

/**
 * Appends a page and makes it current. Without a format, the current page's size is reused.
 * @returns the document, for chaining.
 */
export function addPage(doc: PdfDocument, format?: PageFormat | readonly [number, number], orientation?: Orientation): PdfDocument {
  const s = doc._
  const page = newPage(doc, format, orientation)
  s.pages.push(page)
  s.current = s.pages.length - 1
  return doc
}

function pageIndex(doc: PdfDocument, n: number): number {
  if (!Number.isInteger(n) || n < 1 || n > doc._.pages.length) {
    throw new PdfError('E_PAGE', `Page ${n} does not exist (document has ${doc._.pages.length} pages)`)
  }
  return n - 1
}

/** Inserts a new page before page `beforePage` (1-based) and makes it current. */
export function insertPage(doc: PdfDocument, beforePage: number, format?: PageFormat | readonly [number, number], orientation?: Orientation): PdfDocument {
  const i = pageIndex(doc, beforePage)
  const page = newPage(doc, format, orientation)
  doc._.pages.splice(i, 0, page)
  doc._.current = i
  return doc
}

/** Deletes page `n` (1-based). The last remaining page cannot be deleted. */
export function deletePage(doc: PdfDocument, n: number): PdfDocument {
  const i = pageIndex(doc, n)
  const s = doc._
  if (s.pages.length === 1) throw new PdfError('E_PAGE', 'Cannot delete the only page')
  s.pages.splice(i, 1)
  if (s.current >= i && s.current > 0) s.current--
  return doc
}

/** Moves page `from` so it becomes page `to` (both 1-based). */
export function movePage(doc: PdfDocument, from: number, to: number): PdfDocument {
  const a = pageIndex(doc, from)
  const b = pageIndex(doc, to)
  const pages = doc._.pages
  const [page] = pages.splice(a, 1)
  pages.splice(b, 0, page as Page)
  doc._.current = b
  return doc
}

/** Makes page `n` (1-based) the target of drawing calls. */
export function setPage(doc: PdfDocument, n: number): PdfDocument {
  doc._.current = pageIndex(doc, n)
  return doc
}

/** Number of pages. */
export function getNumberOfPages(doc: PdfDocument): number {
  return doc._.pages.length
}

/** Size and number of a page, in document units. */
export interface PageInfo {
  pageNumber: number
  width: number
  height: number
}

/** Returns the number and size (in document units) of page `n`, or of the current page. */
export function getPageInfo(doc: PdfDocument, n?: number): PageInfo {
  const i = n === undefined ? doc._.current : pageIndex(doc, n)
  const p = doc._.pages[i] as Page
  return { pageNumber: i + 1, width: p.width / doc._.k, height: p.height / doc._.k }
}

/** The current page. */
export function currentPage(doc: PdfDocument): Page {
  return doc._.pages[doc._.current] as Page
}

const MERGE_EVERY = 8

/**
 * Appends a chunk to a page's content. Every MERGE_EVERY chunks the recent ones are joined into one
 * flat string: operator strings built with `+=` are V8 ropes that keep every small piece alive
 * (measured: about 1.6 KB per chunk), and merging releases them. Earlier blocks are never re-copied,
 * so long pages stay linear.
 */
export function pushContent(page: Page, chunk: string): void {
  const c = page.content
  c.push(chunk)
  if (c.length - page.merged >= MERGE_EVERY) {
    c.push(c.splice(page.merged).join(''))
    page.merged = c.length
  }
}

/** Appends raw operators to the current page's content stream. Internal building block. */
export function emit(doc: PdfDocument, ops: string): void {
  pushContent(currentPage(doc), ops + '\n')
}

/** Emits a graphics-state operator on the current page only if it differs from the last one. */
export function ensure(doc: PdfDocument, key: string, op: string): void {
  const page = currentPage(doc)
  if (page.gs[key] !== op) {
    page.gs[key] = op
    pushContent(page, op + '\n')
  }
}

/** Registers a shared resource once (by `key`) and returns it. */
export function useResource(doc: PdfDocument, key: string, create: (index: number) => Resource): Resource {
  let r = doc._.resources.get(key)
  if (!r) {
    r = create(doc._.resources.size + 1)
    doc._.resources.set(key, r)
  }
  return r
}

/** Registers an output hook once per document under `key`. */
export function useHook(doc: PdfDocument, key: string, hook: OutputHook): void {
  if (!doc._.hooks.has(key)) doc._.hooks.set(key, hook)
}

// ---- Graphics state setters ------------------------------------------------------------------

/** Sets the stroke colour for lines and shape outlines. */
export function setDrawColor(doc: PdfDocument, color: Color): PdfDocument {
  doc._.state.drawColor = colorOp(color, true)
  return doc
}

/** Sets the fill colour for shapes. */
export function setFillColor(doc: PdfDocument, color: Color): PdfDocument {
  doc._.state.fillColor = colorOp(color, false)
  return doc
}

/** Sets the text colour. */
export function setTextColor(doc: PdfDocument, color: Color): PdfDocument {
  doc._.state.textColor = colorOp(color, false)
  return doc
}

function length(doc: PdfDocument, v: number, what: string): number {
  if (!Number.isFinite(v) || v < 0) throw new PdfError('E_NUMBER', `${what} must be a non-negative number, got ${v}`)
  return v * doc._.k
}

/** Sets the line width in document units. */
export function setLineWidth(doc: PdfDocument, width: number): PdfDocument {
  doc._.state.lineWidth = length(doc, width, 'Line width')
  return doc
}

/** Line end style. */
export type LineCap = 'butt' | 'round' | 'square' | 0 | 1 | 2
/** Line corner style. */
export type LineJoin = 'miter' | 'round' | 'bevel' | 0 | 1 | 2

function styleIndex(value: string | number, names: readonly string[], what: string): number {
  const i = typeof value === 'number' ? value : names.indexOf(value)
  if (!Number.isInteger(i) || i < 0 || i >= names.length) throw new PdfError('E_ARGUMENT', `Unknown ${what} "${String(value)}"`)
  return i
}

/** Sets how line ends are drawn. */
export function setLineCap(doc: PdfDocument, cap: LineCap): PdfDocument {
  doc._.state.lineCap = `${styleIndex(cap, ['butt', 'round', 'square'], 'line cap')} J`
  return doc
}

/** Sets how line corners are drawn. */
export function setLineJoin(doc: PdfDocument, join: LineJoin): PdfDocument {
  doc._.state.lineJoin = `${styleIndex(join, ['miter', 'round', 'bevel'], 'line join')} j`
  return doc
}

/** Sets the miter limit for `'miter'` joins. */
export function setLineMiterLimit(doc: PdfDocument, limit: number): PdfDocument {
  if (!Number.isFinite(limit) || limit < 1) throw new PdfError('E_NUMBER', 'Miter limit must be ≥ 1')
  doc._.state.miterLimit = limit
  return doc
}

/**
 * Sets a dash pattern in document units, e.g. `[3, 1]`. An empty array draws solid lines.
 * @param phase offset into the pattern at which to start.
 */
export function setLineDashPattern(doc: PdfDocument, pattern: readonly number[], phase = 0): PdfDocument {
  const parts = pattern.map((v) => num(length(doc, v, 'Dash length')))
  doc._.state.dash = `[${parts.join(' ')}] ${num(length(doc, phase, 'Dash phase'))} d`
  return doc
}

/** Sets extra spacing between characters, in document units. */
export function setCharSpace(doc: PdfDocument, space: number): PdfDocument {
  if (!Number.isFinite(space)) throw new PdfError('E_NUMBER', 'Character spacing must be finite')
  doc._.state.charSpace = space * doc._.k
  return doc
}

/** Sets the line height as a multiple of the font size (default 1.15). */
export function setLineHeightFactor(doc: PdfDocument, factor: number): PdfDocument {
  if (!Number.isFinite(factor) || factor <= 0) throw new PdfError('E_NUMBER', 'Line height factor must be positive')
  doc._.state.lineHeightFactor = factor
  return doc
}

/** Sets the font size in points. */
export function setFontSize(doc: PdfDocument, size: number): PdfDocument {
  if (!Number.isFinite(size) || size <= 0) throw new PdfError('E_NUMBER', 'Font size must be positive')
  doc._.state.fontSize = size
  return doc
}

/** The current font size in points. */
export function getFontSize(doc: PdfDocument): number {
  return doc._.state.fontSize
}

/** The current line height (font size × line height factor) in document units. */
export function getLineHeight(doc: PdfDocument): number {
  const s = doc._.state
  return (s.fontSize * s.lineHeightFactor) / doc._.k
}

/** Saves all drawing settings and the PDF graphics state (`q`). Pair with {@link restoreGraphicsState}. */
export function saveGraphicsState(doc: PdfDocument): PdfDocument {
  const s = doc._
  s.stateStack.push({ ...s.state })
  const page = currentPage(doc)
  page.stack.push({ ...page.gs })
  emit(doc, 'q')
  return doc
}

/** Restores the settings saved by the matching {@link saveGraphicsState} (`Q`). */
export function restoreGraphicsState(doc: PdfDocument): PdfDocument {
  const s = doc._
  const page = currentPage(doc)
  const saved = s.stateStack.pop()
  const gs = page.stack.pop()
  if (!saved || !gs) throw new PdfError('E_STATE', 'restoreGraphicsState called without a matching saveGraphicsState on this page')
  s.state = saved
  page.gs = gs
  emit(doc, 'Q')
  return doc
}

// ---- Document-level settings -------------------------------------------------------------------

/** Sets document metadata (title, author, …). Merges with values set earlier. */
export function setDocumentProperties(doc: PdfDocument, props: DocumentProperties): PdfDocument {
  doc._.props = { ...doc._.props, ...props }
  return doc
}

/** Sets the document's natural language, e.g. `'en-US'` (BCP 47). */
export function setLanguage(doc: PdfDocument, lang: string): PdfDocument {
  if (!/^[a-zA-Z]{1,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(lang)) throw new PdfError('E_ARGUMENT', `Invalid language tag "${lang}"`)
  doc._.language = lang
  return doc
}

/** Sets the creation date written to the document info. */
export function setCreationDate(doc: PdfDocument, date: Date): PdfDocument {
  if (Number.isNaN(date.getTime())) throw new PdfError('E_ARGUMENT', 'Invalid Date')
  doc._.creationDate = date
  return doc
}

/** Sets the file identifier (32 hex digits). */
export function setFileId(doc: PdfDocument, id: string): PdfDocument {
  if (!/^[0-9a-f]{32}$/i.test(id)) throw new PdfError('E_ARGUMENT', 'fileId must be 32 hex digits')
  doc._.fileId = id.toUpperCase()
  return doc
}

/**
 * Replaces every occurrence of `alias` in page text with the final page count when the file is
 * written — use it for "Page 1 of {total}" footers.
 */
export function putTotalPages(doc: PdfDocument, alias: string): PdfDocument {
  if (alias.length === 0) throw new PdfError('E_ARGUMENT', 'Alias must not be empty')
  doc._.totalPagesAlias = alias
  return doc
}
