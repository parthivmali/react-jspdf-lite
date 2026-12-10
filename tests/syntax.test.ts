import { describe, expect, it } from 'vitest'
import { PdfError } from 'jspdf-lite'
import { hexBytes, latin1, literal, name, num, pdfDate, textString } from '../src/lib/pdf/syntax.js'
import { concat } from '../src/lib/pdf/writer.js'

describe('num', () => {
  it('formats without exponent, trailing zeros or -0', () => {
    expect(num(0)).toBe('0')
    expect(num(-0)).toBe('0')
    expect(num(-0.0001)).toBe('0')
    expect(num(12)).toBe('12')
    expect(num(1.5)).toBe('1.5')
    expect(num(595.2756)).toBe('595.276')
    expect(num(1e-7)).toBe('0')
    expect(num(1e20)).toBe('100000000000000000000')
    expect(num(-3.14159, 2)).toBe('-3.14')
    expect(num(0.70710678, 5)).toBe('0.70711')
  })
  it('rejects NaN and infinities (RT-SEC-STRING-INJECT: no NaN in output)', () => {
    for (const v of [NaN, Infinity, -Infinity]) expect(() => num(v)).toThrowError(PdfError)
  })
})

describe('literal', () => {
  it('escapes delimiters and line breaks so a string cannot end early', () => {
    expect(literal('a(b)c\\d')).toBe('(a\\(b\\)c\\\\d)')
    expect(literal('x\ry\nz')).toBe('(x\\ry\\nz)')
    expect(literal(') Tj /JS (alert(1)) ')).toBe('(\\) Tj /JS \\(alert\\(1\\)\\) )')
  })
})

describe('name', () => {
  it('escapes delimiters, whitespace and non-ASCII as #XX', () => {
    expect(name('F1')).toBe('/F1')
    expect(name('A B/C>>')).toBe('/A#20B#2FC#3E#3E')
    expect(name('é#')).toBe('/#E9#23')
  })
  it('rejects empty names and characters above U+00FF', () => {
    expect(() => name('')).toThrowError(PdfError)
    expect(() => name('漢')).toThrowError(/Latin-1/)
  })
})

describe('textString / hexBytes / pdfDate / latin1', () => {
  it('uses literals for printable ASCII and UTF-16BE hex otherwise', () => {
    expect(textString('Hello')).toBe('(Hello)')
    expect(textString('é')).toBe('<FEFF00E9>')
    expect(textString('a\nb')).toBe('<FEFF0061000A0062>')
    expect(textString('😀')).toBe('<FEFFD83DDE00>')
  })
  it('hex-encodes bytes', () => {
    expect(hexBytes([0, 15, 255])).toBe('<000FFF>')
  })
  it('formats dates in UTC and rejects invalid dates', () => {
    expect(pdfDate(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)))).toBe('D:20260102030405Z')
    expect(() => pdfDate(new Date(NaN))).toThrowError(PdfError)
  })
  it('converts byte strings and concatenates chunks', () => {
    expect(Array.from(latin1('A\xff'))).toEqual([65, 255])
    expect(Array.from(concat([latin1('ab'), new Uint8Array(0), latin1('c')]))).toEqual([97, 98, 99])
  })
})
