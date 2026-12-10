import { PdfError, type PdfWarning } from '../errors.js'
import type { FontFace, FontStyle, OutputContext, PdfDocument } from '../core/document.js'
import { literal, name } from '../pdf/syntax.js'
import { VERTICAL, WIDTHS } from './standard-metrics.js'

// WinAnsiEncoding codes 0x80–0x9F that differ from Latin-1, as [code, unicode] pairs (ISO 32000-1 D.2).
const WIN_ANSI_HIGH: readonly number[] = [
  0x80, 0x20ac, 0x82, 0x201a, 0x83, 0x0192, 0x84, 0x201e, 0x85, 0x2026, 0x86, 0x2020, 0x87, 0x2021,
  0x88, 0x02c6, 0x89, 0x2030, 0x8a, 0x0160, 0x8b, 0x2039, 0x8c, 0x0152, 0x8e, 0x017d, 0x91, 0x2018,
  0x92, 0x2019, 0x93, 0x201c, 0x94, 0x201d, 0x95, 0x2022, 0x96, 0x2013, 0x97, 0x2014, 0x98, 0x02dc,
  0x99, 0x2122, 0x9a, 0x0161, 0x9b, 0x203a, 0x9c, 0x0153, 0x9e, 0x017e, 0x9f, 0x0178,
]
let winAnsiMap: Map<number, number> | undefined

/** Maps a Unicode code unit to a WinAnsi byte, or -1 when the encoding has no such character. */
export function winAnsiCode(u: number): number {
  if ((u >= 0x20 && u <= 0x7e) || (u >= 0xa0 && u <= 0xff)) return u
  if (u === 0x09) return 0x20
  if (!winAnsiMap) {
    winAnsiMap = new Map()
    for (let i = 0; i < WIN_ANSI_HIGH.length; i += 2) winAnsiMap.set(WIN_ANSI_HIGH[i + 1] as number, WIN_ANSI_HIGH[i] as number)
  }
  return winAnsiMap.get(u) ?? -1
}

const decoded = new Map<string, Uint16Array>()
function widthTable(key: string): Uint16Array {
  let t = decoded.get(key)
  if (!t) {
    const s = WIDTHS[key] as string
    t = new Uint16Array(224)
    for (let i = 0; i < 224; i++) t[i] = parseInt(s.slice(i * 2, i * 2 + 2), 36)
    decoded.set(key, t)
  }
  return t
}

const FAMILIES: Record<string, readonly [string, string, string, string]> = {
  // [normal, bold, italic, bolditalic] PostScript names
  helvetica: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'],
  times: ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'],
  courier: ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'],
  symbol: ['Symbol', 'Symbol', 'Symbol', 'Symbol'],
  zapfdingbats: ['ZapfDingbats', 'ZapfDingbats', 'ZapfDingbats', 'ZapfDingbats'],
}
const STYLES: readonly FontStyle[] = ['normal', 'bold', 'italic', 'bolditalic']

function metricsKey(ps: string): string {
  if (ps.startsWith('Courier')) return ps.includes('Bold') ? 'courierBold' : 'courier'
  if (ps.startsWith('Helvetica')) return ps.includes('Bold') ? 'helveticaBold' : 'helvetica'
  if (ps === 'Symbol') return 'symbol'
  if (ps === 'ZapfDingbats') return 'zapfDingbats'
  return { 'Times-Roman': 'timesRoman', 'Times-Bold': 'timesBold', 'Times-Italic': 'timesItalic' }[ps] ?? 'timesBoldItalic'
}

function standardFace(ps: string): FontFace {
  const key = metricsKey(ps)
  const builtin = key === 'symbol' || key === 'zapfDingbats'
  const mono = key.startsWith('courier')
  const [ascent, descent, capHeight] = VERTICAL[key] as readonly [number, number, number]
  const code = (u: number): number => (builtin ? (u >= 0x20 && u <= 0xff ? u : -1) : winAnsiCode(u))
  const widthOf = (c: number): number => (mono ? 600 : (widthTable(key)[c - 32] as number))
  return {
    id: ps,
    ascent,
    descent,
    capHeight,
    width(text: string): number {
      let w = 0
      for (let i = 0; i < text.length; i++) {
        const c = code(text.charCodeAt(i))
        w += widthOf(c < 0 ? 0x3f : c)
      }
      return w
    },
    encode(text: string, warn: (w: PdfWarning) => void): string {
      let bytes = ''
      for (let i = 0; i < text.length; i++) {
        const u = text.charCodeAt(i)
        let c = code(u)
        if (c < 0) {
          warn({ code: 'W_UNMAPPABLE_CHAR', message: `"${text[i]}" (U+${u.toString(16).toUpperCase().padStart(4, '0')}) is not available in ${ps}; drawn as "?". Use a TrueType font from jspdf-lite/fonts for Unicode text.` })
          c = 0x3f
        }
        bytes += String.fromCharCode(c)
      }
      return literal(bytes)
    },
    write(ctx: OutputContext): number {
      const n = ctx.w.alloc()
      ctx.w.object(n, `<</Type/Font/Subtype/Type1/BaseFont${name(ps)}${builtin ? '' : '/Encoding/WinAnsiEncoding'}>>`)
      return n
    },
  }
}

/** Resolves a family + style to a font face, looking at custom fonts first. */
export function resolveFont(doc: PdfDocument, family: string, style: FontStyle): FontFace {
  const fam = family.toLowerCase()
  const custom = doc._.fonts.get(fam)
  if (custom) {
    const f = custom.get(style) ?? custom.get('normal')
    if (f) return f
  }
  const names = FAMILIES[fam]
  if (!names) throw new PdfError('E_FONT', `Unknown font "${family}". Standard fonts: helvetica, times, courier, symbol, zapfdingbats; add others with addFont from jspdf-lite/fonts.`)
  const ps = names[STYLES.indexOf(style)] as string
  // Standard faces hold no document state, so one immutable instance per font is shared.
  let face = standardFaces.get(ps)
  if (!face) {
    face = standardFace(ps)
    standardFaces.set(ps, face)
  }
  return face
}
const standardFaces = new Map<string, FontFace>()

function normalizeStyle(style: string | undefined, weight: string | number | undefined): FontStyle {
  let s = (style ?? 'normal').toLowerCase().replace(/[\s-]/g, '')
  if (s === 'oblique') s = 'italic'
  if (s === 'boldoblique' || s === 'italicbold') s = 'bolditalic'
  if (s === '' || s === 'regular' || s === 'roman') s = 'normal'
  if (weight === 'bold' || (typeof weight === 'number' && weight >= 600)) s = s === 'italic' ? 'bolditalic' : s === 'normal' ? 'bold' : s
  if (!(STYLES as readonly string[]).includes(s)) throw new PdfError('E_FONT', `Unknown font style "${style}"`)
  return s as FontStyle
}

/**
 * Selects the font for following text calls.
 * @param family `helvetica`, `times`, `courier`, `symbol`, `zapfdingbats`, or a family added with `addFont`.
 * @param style `normal`, `bold`, `italic` or `bolditalic`. Default: `normal`.
 * @param weight Optional CSS-like weight; `'bold'` or ≥ 600 selects the bold variant.
 * @throws {PdfError} `E_FONT` for unknown families or styles.
 */
export function setFont(doc: PdfDocument, family: string, style?: string, weight?: string | number): PdfDocument {
  const st = normalizeStyle(style, weight)
  resolveFont(doc, family, st)
  doc._.state.family = family.toLowerCase()
  doc._.state.style = st
  return doc
}

/** The current font family and style. */
export function getFont(doc: PdfDocument): { family: string; style: FontStyle; id: string } {
  const s = doc._.state
  return { family: s.family, style: s.style, id: resolveFont(doc, s.family, s.style).id }
}

/** Lists the available font families and their styles (standard fonts plus fonts added with `addFont`). */
export function getFontList(doc: PdfDocument): Record<string, FontStyle[]> {
  const out: Record<string, FontStyle[]> = {}
  for (const fam of Object.keys(FAMILIES)) out[fam] = [...STYLES]
  for (const [fam, faces] of doc._.fonts) out[fam] = [...faces.keys()] as FontStyle[]
  return out
}

/** The face for the current font, registered as a page resource. Returns the resource name. */
export function currentFont(doc: PdfDocument): { face: FontFace; res: string } {
  const s = doc._.state
  const face = resolveFont(doc, s.family, s.style)
  const r = doc._.resources.get('font:' + face.id)
  if (r) return { face, res: r.name }
  let count = 0
  for (const x of doc._.resources.values()) if (x.category === 'Font') count++
  const res = `F${count + 1}`
  doc._.resources.set('font:' + face.id, { category: 'Font', name: res, write: (ctx) => face.write(ctx) })
  return { face, res }
}
