import { PdfError } from '../errors.js'

/** Measurement units accepted by `createPdf`. A number is a custom scale: points per user unit. */
export type Unit = 'pt' | 'mm' | 'cm' | 'in' | 'px' | 'pc' | 'em' | 'ex' | number

/** Named page formats (ISO A/B/C series, DL, and North American sizes). */
export type PageFormat =
  | `a${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10}`
  | `b${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10}`
  | `c${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10}`
  | 'dl' | 'letter' | 'government-letter' | 'legal' | 'junior-legal' | 'ledger' | 'tabloid' | 'credit-card'

/** Page orientation. `'p'`/`'l'` are accepted as shorthands. */
export type Orientation = 'portrait' | 'landscape' | 'p' | 'l'

/** Points per user unit. `px` is the CSS pixel (1px = 0.75pt). */
export function unitScale(unit: Unit): number {
  if (typeof unit === 'number') {
    if (!(unit > 0) || !Number.isFinite(unit)) throw new PdfError('E_UNIT', `Custom unit scale must be a positive number, got ${unit}`)
    return unit
  }
  switch (unit) {
    case 'pt': return 1
    case 'mm': return 72 / 25.4
    case 'cm': return 72 / 2.54
    case 'in': return 72
    case 'px': return 72 / 96
    case 'pc':
    case 'em': return 12
    case 'ex': return 6
    default: throw new PdfError('E_UNIT', `Unknown unit "${String(unit)}"`)
  }
}

// ISO 216 / 269 sizes in millimetres, smallest side first, for sizes 0..10.
const ISO: Record<string, readonly number[]> = {
  a: [841, 1189, 594, 841, 420, 594, 297, 420, 210, 297, 148, 210, 105, 148, 74, 105, 52, 74, 37, 52, 26, 37],
  b: [1000, 1414, 707, 1000, 500, 707, 353, 500, 250, 353, 176, 250, 125, 176, 88, 125, 62, 88, 44, 62, 31, 44],
  c: [917, 1297, 648, 917, 458, 648, 324, 458, 229, 324, 162, 229, 114, 162, 81, 114, 57, 81, 40, 57, 28, 40],
}

// Sizes defined in points.
const POINTS: Record<string, readonly [number, number]> = {
  letter: [612, 792],
  'government-letter': [576, 756],
  legal: [612, 1008],
  'junior-legal': [576, 360],
  ledger: [1224, 792],
  tabloid: [792, 1224],
  'credit-card': [153, 243],
}

const mmToPt = (mm: number): number => Math.round((mm * 72 / 25.4) * 100) / 100

/** Returns `[width, height]` in points for a named format (before orientation is applied). */
export function formatSize(format: string): [number, number] {
  const f = format.toLowerCase()
  const pts = POINTS[f]
  if (pts) return [pts[0], pts[1]]
  if (f === 'dl') return [mmToPt(110), mmToPt(220)]
  const series = ISO[f.charAt(0)]
  const idx = Number(f.slice(1))
  if (series && /^[abc](?:10|[0-9])$/.test(f)) {
    return [mmToPt(series[idx * 2] as number), mmToPt(series[idx * 2 + 1] as number)]
  }
  throw new PdfError('E_FORMAT', `Unknown page format "${format}"`)
}

/**
 * Resolves a format plus orientation to `[width, height]` in points.
 * A custom `[w, h]` array is given in user units and scaled by `k`.
 */
export function pageSize(format: PageFormat | string | readonly [number, number], orientation: Orientation | undefined, k: number): [number, number] {
  let w: number
  let h: number
  if (typeof format === 'string') {
    [w, h] = formatSize(format)
  } else {
    w = format[0] * k
    h = format[1] * k
    if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) {
      throw new PdfError('E_FORMAT', 'Custom page size must be two positive finite numbers')
    }
  }
  if (orientation !== undefined) {
    const o = orientation[0]
    if (o !== 'p' && o !== 'l') throw new PdfError('E_ARGUMENT', `Unknown orientation "${orientation}"`)
    if ((o === 'p' && w > h) || (o === 'l' && w < h)) [w, h] = [h, w]
  }
  // PDF viewers limit pages to 14,400pt (ISO 32000-1 Annex C).
  if (w > 14400 || h > 14400) throw new PdfError('E_LIMIT', 'Page size exceeds the 14,400pt PDF limit')
  return [w, h]
}
