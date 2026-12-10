// Serialization of PDF primitive values (ISO 32000-1 §7.3). Every user-supplied value that reaches a
// PDF object goes through one of these functions — this is the defence against object injection
// (jsPDF GHSA-7x6v, GHSA-9vjf, GHSA-p5xg, GHSA-pqxr).
import { PdfError } from '../errors.js'

/**
 * Formats a finite number with at most `digits` decimals, without exponent notation or `-0`.
 * @throws {PdfError} `E_NUMBER` when the value is NaN or infinite.
 */
export function num(value: number, digits = 3): string {
  if (!Number.isFinite(value)) throw new PdfError('E_NUMBER', `Expected a finite number, got ${String(value)}`)
  const f = 10 ** digits
  // Beyond 2^53 / f the scaled value loses integer precision; decimals are meaningless there anyway.
  if (Math.abs(value) * f >= 2 ** 53) return Math.round(value).toFixed(0)
  const r = Math.round(value * f) / f
  if (r === 0) return '0'
  if (Number.isInteger(r)) return String(r)
  let s = r.toFixed(digits)
  // toFixed never uses exponent notation for |r| < 1e21; trim trailing zeros.
  let end = s.length
  while (s.charCodeAt(end - 1) === 48) end--
  s = s.slice(0, end)
  return s
}

/** Escapes a byte string (chars 0–255) as a PDF literal string, including the parentheses. */
export function literal(bytes: string): string {
  let out = '('
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes.charCodeAt(i)
    if (c === 0x28 || c === 0x29 || c === 0x5c) out += '\\' + bytes[i]
    else if (c === 0x0d) out += '\\r'
    else if (c === 0x0a) out += '\\n'
    else out += bytes[i]
  }
  return out + ')'
}

const HEX = '0123456789ABCDEF'

/** Encodes bytes as a PDF hex string, including the angle brackets. */
export function hexBytes(bytes: ArrayLike<number>): string {
  let out = '<'
  for (let i = 0; i < bytes.length; i++) {
    const b = (bytes[i] as number) & 0xff
    out += HEX.charAt(b >> 4) + HEX.charAt(b & 15)
  }
  return out + '>'
}

/**
 * Encodes a PDF text string (document info, outlines, annotations): a literal string when every char
 * is printable ASCII, otherwise UTF-16BE with a byte-order mark as a hex string.
 */
export function textString(value: string): string {
  let ascii = true
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i)
    if (c < 0x20 || c > 0x7e) { ascii = false; break }
  }
  if (ascii) return literal(value)
  const bytes: number[] = [0xfe, 0xff]
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i)
    bytes.push(c >> 8, c & 0xff)
  }
  return hexBytes(bytes)
}

/**
 * Encodes a PDF name object, including the leading slash. Characters outside the regular printable
 * range and PDF delimiters are written as `#XX` escapes, so a name can never break out of its token.
 * @throws {PdfError} `E_ARGUMENT` for an empty name or a character above U+00FF.
 */
export function name(value: string): string {
  if (value.length === 0) throw new PdfError('E_ARGUMENT', 'A PDF name must not be empty')
  let out = '/'
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i)
    if (c > 0xff) throw new PdfError('E_ARGUMENT', `PDF names must be Latin-1, got U+${c.toString(16)}`)
    const delimiter = c === 0x23 || c === 0x25 || c === 0x28 || c === 0x29 || c === 0x2f || c === 0x3c ||
      c === 0x3e || c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d
    if (c < 0x21 || c > 0x7e || delimiter) out += '#' + HEX.charAt(c >> 4) + HEX.charAt(c & 15)
    else out += value[i]
  }
  return out
}

/** Formats a date as PDF date text (without parentheses), e.g. `D:20261130120000Z`. Uses UTC. */
export function pdfDate(date: Date): string {
  if (Number.isNaN(date.getTime())) throw new PdfError('E_ARGUMENT', 'Invalid Date')
  const p = (n: number, w = 2): string => String(n).padStart(w, '0')
  return `D:${p(date.getUTCFullYear(), 4)}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}` +
    `${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`
}

/** Converts a byte string (every char ≤ U+00FF) to bytes. */
export function latin1(s: string): Uint8Array {
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}
