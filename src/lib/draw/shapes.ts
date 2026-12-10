import { currentPage, emit, ensure, type PdfDocument } from '../core/document.js'
import { PdfError } from '../errors.js'
import { num } from '../pdf/syntax.js'

/**
 * How a shape is painted:
 * - `'S'` / `'D'` stroke (default) · `'F'` / `'f'` fill · `'FD'` / `'DF'` / `'B'` fill then stroke
 * - `'f*'` / `'B*'` the same with the even-odd rule
 * - `'n'` end the path without painting
 * - `null` keep the path pending for a following {@link clip} or {@link paint}
 */
export type PaintStyle = 'S' | 'D' | 'F' | 'f' | 'FD' | 'DF' | 'B' | 'F*' | 'f*' | 'B*' | 'FD*' | 'DF*' | 'n' | null

function paintOp(style: Exclude<PaintStyle, null> | undefined): string {
  switch (style ?? 'S') {
    case 'S': case 'D': return 'S'
    case 'F': case 'f': return 'f'
    case 'FD': case 'DF': case 'B': return 'B'
    case 'F*': case 'f*': return 'f*'
    case 'B*': case 'FD*': case 'DF*': return 'B*'
    case 'n': return 'n'
    default: throw new PdfError('E_ARGUMENT', `Unknown paint style "${String(style)}"`)
  }
}

/** Emits the graphics state a paint operator needs, then returns it. */
function prepare(doc: PdfDocument, style: Exclude<PaintStyle, null> | undefined): string {
  const op = paintOp(style)
  const st = doc._.state
  if (op === 'S' || op === 'B' || op === 'B*') {
    ensure(doc, 'stroke', st.drawColor)
    ensure(doc, 'w', `${num(st.lineWidth)} w`)
    ensure(doc, 'J', st.lineCap)
    ensure(doc, 'j', st.lineJoin)
    ensure(doc, 'd', st.dash)
    ensure(doc, 'M', `${num(st.miterLimit)} M`)
  }
  if (op !== 'S' && op !== 'n') ensure(doc, 'fill', st.fillColor)
  return op
}

/**
 * Paints a complete path. With style `null` the path is kept pending instead, so a following
 * {@link clip} or {@link paint} can use it.
 */
function finish(doc: PdfDocument, path: string, style: PaintStyle | undefined): void {
  if (style === null) {
    currentPage(doc).path.push(path)
    return
  }
  const op = prepare(doc, style)
  emit(doc, `${path} ${op}`)
}

/** Converts user coordinates to PDF points (origin bottom-left). */
function P(doc: PdfDocument, x: number, y: number): string {
  const k = doc._.k
  return `${num(x * k)} ${num(currentPage(doc).height - y * k)}`
}

/** Draws a straight line from (`x1`, `y1`) to (`x2`, `y2`). */
export function line(doc: PdfDocument, x1: number, y1: number, x2: number, y2: number, style: PaintStyle = 'S'): PdfDocument {
  finish(doc, `${P(doc, x1, y1)} m ${P(doc, x2, y2)} l`, style)
  return doc
}

/** Draws a rectangle with its top-left corner at (`x`, `y`). */
export function rect(doc: PdfDocument, x: number, y: number, w: number, h: number, style?: PaintStyle): PdfDocument {
  const k = doc._.k
  finish(doc, `${P(doc, x, y)} ${num(w * k)} ${num(-h * k)} re`, style)
  return doc
}

// Bézier circle constant 4/3·(√2 − 1), written as a literal: a computed top-level value would be
// kept by bundlers even when no shape is used (caught by RT-SIZE-TREESHAKE).
const KAPPA = 0.5522847498307936

/** Appends an ellipse path (four Bézier quarters) centred at (`cx`, `cy`). */
function ellipsePath(doc: PdfDocument, cx: number, cy: number, rx: number, ry: number): string {
  const ox = rx * KAPPA
  const oy = ry * KAPPA
  const c = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): string =>
    `${P(doc, x1, y1)} ${P(doc, x2, y2)} ${P(doc, x3, y3)} c`
  return [
    `${P(doc, cx + rx, cy)} m`,
    c(cx + rx, cy - oy, cx + ox, cy - ry, cx, cy - ry),
    c(cx - ox, cy - ry, cx - rx, cy - oy, cx - rx, cy),
    c(cx - rx, cy + oy, cx - ox, cy + ry, cx, cy + ry),
    c(cx + ox, cy + ry, cx + rx, cy + oy, cx + rx, cy),
  ].join(' ')
}

/** Draws an ellipse centred at (`x`, `y`) with radii `rx`, `ry`. */
export function ellipse(doc: PdfDocument, x: number, y: number, rx: number, ry: number, style?: PaintStyle): PdfDocument {
  finish(doc, ellipsePath(doc, x, y, rx, ry), style)
  return doc
}

/** Draws a circle centred at (`x`, `y`). */
export function circle(doc: PdfDocument, x: number, y: number, r: number, style?: PaintStyle): PdfDocument {
  return ellipse(doc, x, y, r, r, style)
}

/** Draws a rectangle with rounded corners (corner radii `rx`, `ry`). */
export function roundedRect(doc: PdfDocument, x: number, y: number, w: number, h: number, rx: number, ry: number, style?: PaintStyle): PdfDocument {
  const rX = Math.min(Math.abs(rx), Math.abs(w) / 2) * Math.sign(w || 1)
  const rY = Math.min(Math.abs(ry), Math.abs(h) / 2) * Math.sign(h || 1)
  const ox = rX * KAPPA
  const oy = rY * KAPPA
  const r = x + w
  const b = y + h
  const c = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): string =>
    `${P(doc, x1, y1)} ${P(doc, x2, y2)} ${P(doc, x3, y3)} c`
  finish(doc, [
    `${P(doc, x + rX, y)} m`,
    `${P(doc, r - rX, y)} l`,
    c(r - rX + ox, y, r, y + rY - oy, r, y + rY),
    `${P(doc, r, b - rY)} l`,
    c(r, b - rY + oy, r - rX + ox, b, r - rX, b),
    `${P(doc, x + rX, b)} l`,
    c(x + rX - ox, b, x, b - rY + oy, x, b - rY),
    `${P(doc, x, y + rY)} l`,
    c(x, y + rY - oy, x + rX - ox, y, x + rX, y),
    'h',
  ].join(' '), style)
  return doc
}

/** Draws a triangle through three points. */
export function triangle(doc: PdfDocument, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, style?: PaintStyle): PdfDocument {
  finish(doc, `${P(doc, x1, y1)} m ${P(doc, x2, y2)} l ${P(doc, x3, y3)} l h`, style)
  return doc
}

/**
 * Draws connected segments starting at (`x`, `y`). Each segment is relative to the previous point:
 * `[dx, dy]` for a straight line, or `[c1x, c1y, c2x, c2y, dx, dy]` for a cubic Bézier.
 * @param scale `[sx, sy]` multipliers applied to every segment. Default `[1, 1]`.
 * @param closed close the path back to the start.
 */
export function lines(
  doc: PdfDocument,
  segments: readonly (readonly number[])[],
  x: number,
  y: number,
  scale: readonly [number, number] = [1, 1],
  style?: PaintStyle,
  closed = false,
): PdfDocument {
  const [sx, sy] = scale
  let cx = x
  let cy = y
  const parts = [`${P(doc, x, y)} m`]
  for (const seg of segments) {
    if (seg.length === 2) {
      cx += (seg[0] as number) * sx
      cy += (seg[1] as number) * sy
      parts.push(`${P(doc, cx, cy)} l`)
    } else if (seg.length === 6) {
      const pts = [0, 2, 4].map((i) => P(doc, cx + (seg[i] as number) * sx, cy + (seg[i + 1] as number) * sy))
      cx += (seg[4] as number) * sx
      cy += (seg[5] as number) * sy
      parts.push(`${pts.join(' ')} c`)
    } else {
      throw new PdfError('E_ARGUMENT', 'Each segment must have 2 (line) or 6 (Bézier) numbers')
    }
  }
  if (closed) parts.push('h')
  finish(doc, parts.join(' '), style)
  return doc
}

// ---- Low-level path construction ---------------------------------------------------------------

/** Starts a new sub-path at (`x`, `y`). Finish the path with {@link paint} or {@link clip}. */
export function moveTo(doc: PdfDocument, x: number, y: number): PdfDocument {
  currentPage(doc).path.push(`${P(doc, x, y)} m`)
  return doc
}

/** Adds a straight segment to (`x`, `y`). */
export function lineTo(doc: PdfDocument, x: number, y: number): PdfDocument {
  currentPage(doc).path.push(`${P(doc, x, y)} l`)
  return doc
}

/** Adds a cubic Bézier segment with control points (`x1`, `y1`), (`x2`, `y2`) ending at (`x3`, `y3`). */
export function curveTo(doc: PdfDocument, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): PdfDocument {
  currentPage(doc).path.push(`${P(doc, x1, y1)} ${P(doc, x2, y2)} ${P(doc, x3, y3)} c`)
  return doc
}

/** Closes the current sub-path. */
export function closePath(doc: PdfDocument): PdfDocument {
  currentPage(doc).path.push('h')
  return doc
}

/** Paints the pending path (built with moveTo/lineTo/curveTo or shapes drawn with style `null`). */
export function paint(doc: PdfDocument, style: Exclude<PaintStyle, null> = 'S'): PdfDocument {
  const page = currentPage(doc)
  if (page.path.length === 0) return doc
  // State operators are not allowed inside a path object, so they go before the buffered path.
  const op = prepare(doc, style)
  emit(doc, `${page.path.join(' ')} ${op}`)
  page.path.length = 0
  return doc
}

/**
 * Intersects the clipping area with the pending path and ends it. Wrap in
 * saveGraphicsState/restoreGraphicsState to limit the clip's scope.
 */
export function clip(doc: PdfDocument, evenOdd = false): PdfDocument {
  const page = currentPage(doc)
  if (page.path.length === 0) throw new PdfError('E_STATE', 'clip() needs a path: draw a shape with style null or use moveTo/lineTo first')
  emit(doc, `${page.path.join(' ')} ${evenOdd ? 'W*' : 'W'} n`)
  page.path.length = 0
  return doc
}
