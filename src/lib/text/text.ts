import { currentPage, emit, ensure, type PdfDocument } from '../core/document.js'
import { PdfError } from '../errors.js'
import { num } from '../pdf/syntax.js'
import { measurer, wrapParagraph } from './measure.js'
import { currentFont } from './standard-fonts.js'

/** Text rendering modes (ISO 32000-1 Table 106). */
export type RenderingMode =
  | 'fill' | 'stroke' | 'fillThenStroke' | 'invisible'
  | 'fillAndAddForClipping' | 'strokeAndAddPathForClipping' | 'fillThenStrokeAndAddToPathForClipping' | 'addToPathForClipping'

const MODES: readonly RenderingMode[] = [
  'fill', 'stroke', 'fillThenStroke', 'invisible',
  'fillAndAddForClipping', 'strokeAndAddPathForClipping', 'fillThenStrokeAndAddToPathForClipping', 'addToPathForClipping',
]

/** Options for {@link text}. */
export interface TextOptions {
  /** Horizontal alignment relative to `x`. `justify` stretches every line but the last of each paragraph to `maxWidth`. */
  align?: 'left' | 'center' | 'right' | 'justify'
  /** Which part of the text sits on `y`. Default `'alphabetic'` (the baseline). */
  baseline?: 'alphabetic' | 'top' | 'middle' | 'bottom' | 'hanging' | 'ideographic'
  /** Wrap lines to this width (document units). */
  maxWidth?: number
  /** Rotation in degrees, counter-clockwise, around (`x`, `y`). */
  angle?: number
  /** Extra space between characters (document units). Default: current setting. */
  charSpace?: number
  /** Line height as a multiple of the font size. Default: current setting. */
  lineHeightFactor?: number
  /** Horizontal scaling; 1 = 100%. */
  horizontalScale?: number
  /** How glyphs are painted. Default `'fill'`. */
  renderingMode?: RenderingMode | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
}

/**
 * Draws text at (`x`, `y`) in document units, with `y` measured from the top of the page.
 * `text` may contain line breaks or be an array of lines.
 *
 * @example
 * text(doc, 'Total: 42', 200, 20, { align: 'right' })
 */
export function text(doc: PdfDocument, value: string | readonly string[], x: number, y: number, options: TextOptions = {}): PdfDocument {
  const s = doc._
  const k = s.k
  const page = currentPage(doc)
  const st = s.state
  const { face, res } = currentFont(doc)
  const size = st.fontSize
  const charSpace = options.charSpace === undefined ? st.charSpace : options.charSpace * k
  const hScale = options.horizontalScale ?? 1
  if (!(hScale > 0) || !Number.isFinite(hScale)) throw new PdfError('E_NUMBER', 'horizontalScale must be positive')
  const lineH = size * (options.lineHeightFactor ?? st.lineHeightFactor)
  const { measure } = measurer(doc, { charSpace: charSpace / k })
  const width = (t: string): number => measure(t) * hScale

  // Paragraphs → lines; remember which lines end a paragraph (not justified).
  const paragraphs = typeof value === 'string' ? value.split(/\r\n|\r|\n/) : value.flatMap((v) => String(v).split(/\r\n|\r|\n/))
  const lines: string[] = []
  const lastOfParagraph: boolean[] = []
  const maxW = options.maxWidth !== undefined && options.maxWidth > 0 ? options.maxWidth * k : 0
  for (const p of paragraphs) {
    if (maxW > 0) wrapParagraph(p, maxW / hScale + 1e-6, measure, lines)
    else lines.push(p)
    while (lastOfParagraph.length < lines.length - 1) lastOfParagraph.push(false)
    lastOfParagraph.push(true)
  }

  // Baseline offset (points, downwards in user space).
  const em = size / 1000
  const base = { alphabetic: 0, top: face.ascent * em, middle: ((face.ascent + face.descent) / 2) * em, bottom: face.descent * em, hanging: face.capHeight * em, ideographic: face.descent * em }[options.baseline ?? 'alphabetic']
  if (base === undefined) throw new PdfError('E_ARGUMENT', `Unknown baseline "${String(options.baseline)}"`)

  const mode = options.renderingMode === undefined ? 0 : typeof options.renderingMode === 'number' ? options.renderingMode : MODES.indexOf(options.renderingMode)
  if (!(mode >= 0 && mode <= 7 && Number.isInteger(mode))) throw new PdfError('E_ARGUMENT', `Unknown rendering mode "${String(options.renderingMode)}"`)

  const angle = ((options.angle ?? 0) * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const X0 = x * k
  const Y0 = page.height - y * k - base * cos
  const X0b = X0 + base * sin

  // Graphics state (emitted only when it changed on this page).
  ensure(doc, 'Tf', `/${res} ${num(size)} Tf`)
  ensure(doc, 'fill', st.textColor)
  if (mode === 1 || mode === 2 || mode === 5 || mode === 6) {
    ensure(doc, 'stroke', st.drawColor)
    ensure(doc, 'w', `${num(st.lineWidth)} w`)
  }
  ensure(doc, 'Tc', `${num(charSpace)} Tc`)
  ensure(doc, 'Tz', `${num(hScale * 100)} Tz`)
  ensure(doc, 'Tr', `${mode} Tr`)

  const align = options.align ?? 'left'
  const rot = angle !== 0
  let out = 'BT\n'
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    const w = width(line)
    let dx = 0
    if (align === 'center') dx = -w / 2
    else if (align === 'right') dx = -w
    const X = X0b + dx * cos + i * lineH * sin
    const Y = Y0 + dx * sin - i * lineH * cos
    out += rot ? `${num(cos, 5)} ${num(sin, 5)} ${num(-sin, 5)} ${num(cos, 5)} ${num(X)} ${num(Y)} Tm\n` : `1 0 0 1 ${num(X)} ${num(Y)} Tm\n`
    if (align === 'justify' && maxW > 0 && !lastOfParagraph[i] && line.includes(' ')) {
      // Distribute the free space over the gaps with TJ offsets (works for every font type).
      const words = line.split(' ')
      const gap = (maxW - w) / (words.length - 1)
      const adj = num((-gap * 1000) / (size * hScale))
      out += '[' + words.map((wd, j) => face.encode(j < words.length - 1 ? wd + ' ' : wd, s.warn)).join(adj) + '] TJ\n'
    } else {
      out += face.encode(line, s.warn) + ' Tj\n'
    }
  }
  emit(doc, out + 'ET')
  return doc
}
