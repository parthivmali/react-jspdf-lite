import { describe, expect, it } from 'vitest'
import { colorOp } from '../src/lib/core/color.js'
import { formatSize, pageSize, unitScale } from '../src/lib/core/units.js'
import { createPdf, getPageInfo, PdfError } from 'jspdf-lite'

describe('units', () => {
  it('converts every unit to points', () => {
    expect(unitScale('pt')).toBe(1)
    expect(unitScale('mm')).toBeCloseTo(2.834645, 5)
    expect(unitScale('cm')).toBeCloseTo(28.34645, 4)
    expect(unitScale('in')).toBe(72)
    expect(unitScale('px')).toBe(0.75)
    expect(unitScale('pc')).toBe(12)
    expect(unitScale('em')).toBe(12)
    expect(unitScale('ex')).toBe(6)
    expect(unitScale(2.5)).toBe(2.5)
  })
  it('rejects unknown or invalid units', () => {
    expect(() => unitScale('furlong' as never)).toThrowError(PdfError)
    expect(() => unitScale(0)).toThrowError(/positive/)
    expect(() => unitScale(NaN)).toThrowError(PdfError)
  })
})

describe('page formats', () => {
  it('matches jsPDF point sizes for ISO and North American formats', () => {
    expect(formatSize('a4')).toEqual([595.28, 841.89])
    expect(formatSize('A3')).toEqual([841.89, 1190.55])
    expect(formatSize('a10')).toEqual([73.7, 104.88])
    expect(formatSize('b10')).toEqual([87.87, 124.72])
    expect(formatSize('c10')).toEqual([79.37, 113.39])
    expect(formatSize('a0')).toEqual([2383.94, 3370.39])
    expect(formatSize('dl')).toEqual([311.81, 623.62])
    expect(formatSize('letter')).toEqual([612, 792])
    expect(formatSize('credit-card')).toEqual([153, 243])
    expect(formatSize('junior-legal')).toEqual([576, 360])
  })
  it('rejects unknown formats', () => {
    for (const f of ['a11', 'd4', 'a', 'letterx', '']) expect(() => formatSize(f)).toThrowError(PdfError)
  })
  it('applies orientation and custom sizes', () => {
    expect(pageSize('a4', 'landscape', 1)).toEqual([841.89, 595.28])
    expect(pageSize('a4', 'l', 1)).toEqual([841.89, 595.28])
    expect(pageSize('junior-legal', 'p', 1)).toEqual([360, 576])
    expect(pageSize([100, 50], undefined, 2)).toEqual([200, 100])
    expect(pageSize([100, 50], 'portrait', 1)).toEqual([50, 100])
    expect(() => pageSize([0, 10], undefined, 1)).toThrowError(/positive/)
    expect(() => pageSize([10, NaN], undefined, 1)).toThrowError(PdfError)
    expect(() => pageSize('a4', 'sideways' as never, 1)).toThrowError(/orientation/)
    expect(() => pageSize([20000, 10], undefined, 1)).toThrowError(/14,400/)
  })
  it('reports page sizes in document units', () => {
    const doc = createPdf({ unit: 'mm', format: 'a4' })
    const info = getPageInfo(doc)
    expect(info.width).toBeCloseTo(210, 1)
    expect(info.height).toBeCloseTo(297, 1)
  })
})

describe('colours', () => {
  it('encodes gray, RGB, hex and CMYK for fill and stroke', () => {
    expect(colorOp(0, false)).toBe('0 g')
    expect(colorOp(255, true)).toBe('1 G')
    expect(colorOp([255, 0, 0], false)).toBe('1 0 0 rg')
    expect(colorOp([51, 102, 153], true)).toBe('0.2 0.4 0.6 RG')
    expect(colorOp([128, 128, 128], false)).toBe('0.502 g')
    expect(colorOp('#ff8000', false)).toBe('1 0.502 0 rg')
    expect(colorOp('#F00', true)).toBe('1 0 0 RG')
    expect(colorOp({ cmyk: [0, 0.5, 1, 0.25] }, false)).toBe('0 0.5 1 0.25 k')
    expect(colorOp({ cmyk: [1, 1, 1, 1] }, true)).toBe('1 1 1 1 K')
  })
  it('rejects malformed colours so nothing but numbers reach the PDF (RT-SEC-STRING-INJECT)', () => {
    const bad: unknown[] = [
      'red', '#12', '#1234567', '0 0 0 rg /JS', -1, 256, NaN, [1, 2], [0, 0, 300], { cmyk: [0, 0, 0] },
      { cmyk: [0, 0, 0, 2] }, null, undefined, {}, true,
    ]
    for (const c of bad) expect(() => colorOp(c as never, false), String(c)).toThrowError(PdfError)
  })
})
