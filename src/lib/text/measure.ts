import type { FontFace, PdfDocument } from '../core/document.js'
import { PdfError } from '../errors.js'
import { resolveFont } from './standard-fonts.js'
import type { FontStyle } from '../core/document.js'

/** Font settings that override the document's current ones for a measurement. */
export interface MeasureOptions {
  /** Font family. Default: current font. */
  font?: string
  /** Font style. Default: current style. */
  fontStyle?: FontStyle
  /** Font size in points. Default: current size. */
  fontSize?: number
  /** Extra space between characters, in document units. Default: current character spacing. */
  charSpace?: number
}

/** A measuring function: string → width in points. */
export type Measurer = (text: string) => number

/** Builds a measurer for the given (or current) font settings. Widths are in points. */
export function measurer(doc: PdfDocument, o: MeasureOptions = {}): { measure: Measurer; face: FontFace; size: number } {
  const s = doc._.state
  const face = resolveFont(doc, o.font ?? s.family, o.fontStyle ?? s.style)
  const size = o.fontSize ?? s.fontSize
  const cs = o.charSpace === undefined ? s.charSpace : o.charSpace * doc._.k
  return { face, size, measure: (t: string) => (face.width(t) * size) / 1000 + cs * t.length }
}

/** Width of a single line of text, in document units. */
export function getTextWidth(doc: PdfDocument, text: string, options?: MeasureOptions): number {
  return measurer(doc, options).measure(text) / doc._.k
}

/** Width and height of (possibly multi-line) text, in document units. */
export function getTextDimensions(doc: PdfDocument, text: string | readonly string[], options?: MeasureOptions): { w: number; h: number } {
  const lines = typeof text === 'string' ? text.split(/\r\n|\r|\n/) : text
  const { measure, size } = measurer(doc, options)
  let w = 0
  for (const l of lines) w = Math.max(w, measure(l))
  const k = doc._.k
  const lh = size * doc._.state.lineHeightFactor
  // Height of n lines: the font size for the first line, plus one line height per extra line.
  const h = lines.length === 0 ? 0 : size + (lines.length - 1) * lh
  return { w: w / k, h: h / k }
}

/**
 * Splits text into lines no wider than `maxWidth` (document units). Breaks at spaces; words wider
 * than a whole line are broken between characters, so text never overflows (jsPDF #3644).
 */
export function splitTextToSize(doc: PdfDocument, text: string | readonly string[], maxWidth: number, options?: MeasureOptions): string[] {
  if (!(maxWidth > 0) || !Number.isFinite(maxWidth)) throw new PdfError('E_NUMBER', `maxWidth must be a positive number, got ${maxWidth}`)
  const { measure } = measurer(doc, options)
  const limit = maxWidth * doc._.k + 1e-6
  const paragraphs = typeof text === 'string' ? text.split(/\r\n|\r|\n/) : text.flatMap((t) => t.split(/\r\n|\r|\n/))
  const out: string[] = []
  for (const p of paragraphs) wrapParagraph(p, limit, measure, out)
  return out
}

/** Greedy line breaking of one paragraph. Appends lines to `out`. */
export function wrapParagraph(p: string, limit: number, measure: Measurer, out: string[]): void {
  const words = p.split(' ')
  const space = measure(' ')
  let line = ''
  let lineW = 0
  words.forEach((word, i) => {
    const ww = measure(word)
    if (i > 0 && lineW + space + ww <= limit) {
      line += ' ' + word
      lineW += space + ww
      return
    }
    if (i > 0) out.push(line)
    // Start a new line with this word. Characters are added one by one, so a word wider than a whole
    // line is broken between characters (a word that fits ends up on the line intact).
    line = ''
    lineW = 0
    for (const ch of word) {
      const cw = measure(ch)
      if (line !== '' && lineW + cw > limit) {
        out.push(line)
        line = ''
        lineW = 0
      }
      line += ch
      lineW += cw
    }
  })
  out.push(line)
}
