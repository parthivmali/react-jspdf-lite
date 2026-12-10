import { PdfError } from '../errors.js'
import { num } from '../pdf/syntax.js'

/**
 * A colour:
 * - `'#rgb'` / `'#rrggbb'` hex string
 * - a number: gray level 0–255 (0 = black)
 * - `[r, g, b]`: each 0–255
 * - `{ cmyk: [c, m, y, k] }`: each 0–1
 */
export type Color = string | number | readonly [number, number, number] | { readonly cmyk: readonly [number, number, number, number] }

function channel(v: number, max: number): string {
  if (!Number.isFinite(v) || v < 0 || v > max) throw new PdfError('E_COLOR', `Colour channel must be between 0 and ${max}, got ${v}`)
  return num(v / max, 4)
}

/**
 * Converts a colour to a PDF colour operator: `stroke` selects `G`/`RG`/`K`, otherwise `g`/`rg`/`k`.
 * Only numbers reach the output, so a colour can never inject PDF syntax (jsPDF GHSA-7x6v).
 * @throws {PdfError} `E_COLOR` for malformed colours.
 */
export function colorOp(color: Color, stroke: boolean): string {
  if (typeof color === 'number') return `${channel(color, 255)} ${stroke ? 'G' : 'g'}`
  if (typeof color === 'string') {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)
    if (!m) throw new PdfError('E_COLOR', `Expected "#rgb" or "#rrggbb", got "${color.slice(0, 32)}"`)
    let hex = m[1] as string
    if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c)
    const n = parseInt(hex, 16)
    return rgb(n >> 16, (n >> 8) & 255, n & 255, stroke)
  }
  if (Array.isArray(color)) {
    if (color.length !== 3) throw new PdfError('E_COLOR', 'RGB colours need exactly three channels')
    return rgb(color[0] as number, color[1] as number, color[2] as number, stroke)
  }
  if (typeof color === 'object' && color !== null && 'cmyk' in color && Array.isArray(color.cmyk) && color.cmyk.length === 4) {
    const [c, m, y, k] = color.cmyk
    return `${channel(c, 1)} ${channel(m, 1)} ${channel(y, 1)} ${channel(k, 1)} ${stroke ? 'K' : 'k'}`
  }
  throw new PdfError('E_COLOR', 'Unsupported colour value')
}

function rgb(r: number, g: number, b: number, stroke: boolean): string {
  if (r === g && g === b) return `${channel(r, 255)} ${stroke ? 'G' : 'g'}`
  return `${channel(r, 255)} ${channel(g, 255)} ${channel(b, 255)} ${stroke ? 'RG' : 'rg'}`
}
