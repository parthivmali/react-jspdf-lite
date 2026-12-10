// Exact-behaviour tests for details that broader tests only exercised loosely (found by mutation
// testing): unit scaling, boundaries, default state, operator selection, exact content streams.
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  addPage, createPdf, deletePage, getFont, getLineHeight, getPageInfo, getTextDimensions, getTextWidth, lines,
  paint, rect, restoreGraphicsState, roundedRect, saveGraphicsState, setCharSpace, setDrawColor, setFileId,
  setFillColor, setFont, setLanguage, setLineCap, setLineJoin, setLineMiterLimit, setLineWidth, setPage,
  splitTextToSize, text, toBytes, useHookForTests,
} from './helpers/locks.js'
import { deflate } from 'jspdf-lite/compress'
import { colorOp } from '../src/lib/core/color.js'
import { formatSize, pageSize } from '../src/lib/core/units.js'
import { name, num, textString } from '../src/lib/pdf/syntax.js'
import { winAnsiCode } from '../src/lib/text/standard-fonts.js'
import { contentStreams, FIXED } from './helpers/pdf.js'

const MM = 72 / 25.4
const content = (d: ReturnType<typeof createPdf>): string => contentStreams(toBytes(d))[0] ?? ''

describe('units and formats', () => {
  it('has the exact North American sizes', () => {
    expect(formatSize('government-letter')).toEqual([576, 756])
    expect(formatSize('legal')).toEqual([612, 1008])
    expect(formatSize('ledger')).toEqual([1224, 792])
    expect(formatSize('tabloid')).toEqual([792, 1224])
    expect(() => formatSize('ba4')).toThrowError(/Unknown page format/)
  })
  it('allows exactly 14,400pt on either side', () => {
    expect(pageSize([14400, 14400], undefined, 1)).toEqual([14400, 14400])
    expect(() => pageSize([10, 14400.5], undefined, 1)).toThrowError(/14,400/)
  })
})

describe('syntax boundaries', () => {
  it('keeps "~" and space literal in text strings and hex-encodes control characters', () => {
    expect(textString('~ ')).toBe('(~ )')
    expect(textString('\x1f')).toBe('<FEFF001F>')
    expect(textString('\x7f')).toBe('<FEFF007F>')
  })
  it('escapes every PDF delimiter in names but keeps "!" and "~"', () => {
    expect(name('#%()/<>[]{}')).toBe('/#23#25#28#29#2F#3C#3E#5B#5D#7B#7D')
    expect(name('!~')).toBe('/!~')
    expect(name('\x7fÿ')).toBe('/#7F#FF')
  })
  it('drops decimals once a value exceeds integer precision at the requested digits', () => {
    expect(num(1e13 + 0.5)).toBe('10000000000001')
  })
  it('rejects colours with text before the hash and non-array CMYK', () => {
    expect(() => colorOp('x#fff', false)).toThrowError(/Expected "#rgb"/)
    expect(() => colorOp({ cmyk: 'abcd' } as never, false)).toThrowError(/Unsupported colour value/)
    expect(() => colorOp({ cmyk: [0, 0, 0] } as never, false)).toThrowError(/Unsupported colour value/)
  })
})

describe('document state', () => {
  it('reports the size of the requested page, not the current one', () => {
    const doc = createPdf({ format: 'a4' })
    addPage(doc, 'a6')
    setPage(doc, 2)
    expect(getPageInfo(doc, 1).width).toBeCloseTo(210, 1)
    expect(getPageInfo(doc).width).toBeCloseTo(105, 1)
  })

  it('keeps the current page when a later page is deleted, and moves back when the current one is', () => {
    const doc = createPdf()
    addPage(doc)
    addPage(doc)
    setPage(doc, 2)
    deletePage(doc, 3)
    expect(getPageInfo(doc).pageNumber).toBe(2)
    deletePage(doc, 2)
    expect(getPageInfo(doc).pageNumber).toBe(1)
  })

  it('switches orientation in document units', () => {
    const doc = createPdf({ format: 'a5' })
    addPage(doc, undefined, 'landscape')
    expect(getPageInfo(doc).width).toBeCloseTo(210, 1)
    expect(getPageInfo(doc).height).toBeCloseTo(148, 1)
  })

  it('scales character spacing and line height by the unit', () => {
    const doc = createPdf({ ...FIXED, unit: 'mm' })
    setCharSpace(doc, 1)
    text(doc, 'x', 0, 10)
    expect(content(doc)).toContain(`${num(MM)} Tc`)
    expect(getLineHeight(doc)).toBeCloseTo((16 * 1.15) / MM, 9)
  })

  it('accepts multi-subtag language tags and normalises file ids to upper case', () => {
    const doc = createPdf({ ...FIXED, fileId: 'abcdefabcdefabcdefabcdefabcdefab' })
    setLanguage(doc, 'zh-Hant-TW')
    const s = Buffer.from(toBytes(doc)).toString('latin1')
    expect(s).toContain('/Lang(zh-Hant-TW)')
    expect(s).toContain('/ID[<ABCDEFABCDEFABCDEFABCDEFABCDEFAB>')
    for (const bad of [`x${'a'.repeat(32)}`, `${'a'.repeat(32)}x`]) {
      expect(() => setFileId(doc, bad)).toThrowError(/32 hex/)
      expect(() => createPdf({ fileId: bad })).toThrowError(/32 hex/)
    }
  })

  it('maps every line cap and join name, and accepts a miter limit of exactly 1', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    const ops: string[] = []
    for (const [cap, join] of [['butt', 'miter'], ['round', 'round'], ['square', 'bevel']] as const) {
      setLineCap(doc, cap)
      setLineJoin(doc, join)
      rect(doc, 0, 0, 1, 1)
    }
    setLineMiterLimit(doc, 1)
    rect(doc, 0, 0, 1, 1)
    for (const l of content(doc).split('\n')) if (/^\d [Jj]$|^1 M$/.test(l)) ops.push(l)
    expect(ops).toEqual(['1 J', '1 j', '2 J', '2 j', '1 M'])
  })

  it('needs a matching save on the same page to restore', () => {
    const doc = createPdf()
    saveGraphicsState(doc)
    addPage(doc)
    expect(() => restoreGraphicsState(doc)).toThrowError(/without a matching/)
  })
})

describe('paint operators and state (exact content)', () => {
  it('uses default black for fills without writing a colour operator', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    rect(doc, 0, 0, 10, 10, 'F')
    expect(content(doc)).toBe('0 841.89 10 -10 re f\n')
  })

  it('emits only stroke state for S, only fill state for F/n, both for B*', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    setDrawColor(doc, '#ff0000')
    setFillColor(doc, '#00ff00')
    setLineWidth(doc, 2)
    rect(doc, 0, 0, 1, 1, 'S')
    expect(content(doc)).toBe('1 0 0 RG\n2 w\n0 841.89 1 -1 re S\n')
    const f = createPdf({ ...FIXED, unit: 'pt' })
    setDrawColor(f, '#ff0000')
    setFillColor(f, '#00ff00')
    rect(f, 0, 0, 1, 1, 'n')
    rect(f, 0, 0, 1, 1, 'F')
    expect(content(f)).toBe('0 841.89 1 -1 re n\n0 1 0 rg\n0 841.89 1 -1 re f\n')
    const b = createPdf({ ...FIXED, unit: 'pt' })
    setDrawColor(b, '#ff0000')
    setFillColor(b, '#00ff00')
    rect(b, 0, 0, 1, 1, 'B*')
    expect(content(b)).toBe('1 0 0 RG\n0.567 w\n0 1 0 rg\n0 841.89 1 -1 re B*\n'.replace('0.567', '0.2'))
  })

  it('paints nothing when no path is pending', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    paint(doc)
    expect(content(doc)).toBe('')
  })

  it('clamps corner radii to half the size', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    roundedRect(doc, 0, 0, 10, 4, 50, 50, 'S')
    // rx → 5, ry → 2: the first segment starts at x + 5 and the right edge curve ends at y + 2.
    expect(content(doc)).toMatch(/^0\.2 w\n5 841\.89 m 5 841\.89 l .* 10 839\.89 c /)
  })

  it('continues line sets from the end of a Bézier segment', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    lines(doc, [[0, 0, 0, 0, 10, 20], [5, 5]], 100, 100, [2, 3])
    // Bézier end = (100 + 20, 100 + 60); the next line adds (10, 15).
    expect(content(doc)).toContain('120 681.89 c 130 666.89 l S')
  })
})

describe('measurement and wrapping in document units', () => {
  it('scales charSpace and dimensions by the unit', () => {
    const doc = createPdf({ unit: 'mm' })
    const w = getTextWidth(doc, 'ab')
    expect(getTextWidth(doc, 'ab', { charSpace: 1 })).toBeCloseTo(w + 2, 9)
    const d = getTextDimensions(doc, 'ab\nab')
    expect(d.w).toBeCloseTo(w, 9)
    expect(d.h).toBeCloseTo((16 + 16 * 1.15) / MM, 9)
  })

  it('keeps a line that is exactly maxWidth wide, in any unit', () => {
    const doc = createPdf({ unit: 'mm' })
    const w = getTextWidth(doc, 'ab cd')
    expect(splitTextToSize(doc, 'ab cd', w)).toEqual(['ab cd'])
    expect(splitTextToSize(doc, 'ab cd', w * 0.99)).toEqual(['ab', 'cd'])
  })
})

describe('text() details (exact content)', () => {
  it('writes the font operator and applies per-call charSpace in document units', () => {
    const doc = createPdf({ ...FIXED, unit: 'mm' })
    text(doc, 'ab', 100, 10, { charSpace: 1, align: 'right' })
    const c = content(doc)
    expect(c.startsWith('/F1 16 Tf\n')).toBe(true)
    expect(c).toContain(`${num(MM)} Tc`)
    const width = getTextWidth(doc, 'ab', { charSpace: 1 }) * MM
    expect(c).toContain(`1 0 0 1 ${num(100 * MM - width)} `)
  })

  it('applies horizontal scale to alignment and justification', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    text(doc, 'ab', 100, 10, { align: 'right', horizontalScale: 0.5 })
    expect(content(doc)).toContain(`1 0 0 1 ${num(100 - (1112 * 16) / 1000 / 2)} 831.89 Tm`)
    const j = createPdf({ ...FIXED, unit: 'pt' })
    text(j, 'a b c d e f g h', 0, 10, { maxWidth: 40, align: 'justify', horizontalScale: 0.5 })
    expect(content(j)).toMatch(/\] TJ/)
  })

  it('wraps scaled text at maxWidth / horizontalScale and justifies with the exact TJ offset', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    // At 50% horizontal scale two "aaaa" words fit in half their unscaled width.
    const half = getTextWidth(doc, 'aaaa aaaa') * 0.5
    text(doc, 'aaaa aaaa aaaa aaaa', 0, 10, { maxWidth: half + 0.01, horizontalScale: 0.5 })
    expect(content(doc).match(/\(aaaa aaaa\) Tj/g)).toHaveLength(2)
    const j = createPdf({ ...FIXED, unit: 'pt' })
    // "a b" is the first line of a wrapping paragraph (the 30-letter word does not fit after it),
    // so it is justified; the paragraph's last line is not.
    text(j, `a b ${'c'.repeat(30)}`, 0, 10, { maxWidth: 100, align: 'justify', horizontalScale: 0.5 })
    // line "a b" = (556 + 278 + 556) × 16/1000 × 0.5 = 11.12pt; gap = 88.88pt;
    // offset = −88.88 × 1000 / (16 × 0.5) = −11110 thousandths of text space.
    expect(content(j)).toContain('[(a )-11110(b)] TJ')
    expect(content(j)).toMatch(/\(c+\) Tj\nET/)
  })

  it('does not wrap or justify without a positive maxWidth', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    text(doc, 'one two three', 0, 10, { maxWidth: 0, align: 'justify' })
    expect(content(doc)).toContain('(one two three) Tj')
  })

  it('does not justify single-word lines', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    text(doc, 'Supercalifragilistic word', 0, 10, { maxWidth: 60, align: 'justify' })
    const c = content(doc)
    // The long word is broken into fragments without spaces: each is drawn with Tj, never stretched.
    expect(c).not.toMatch(/\(Super[^ )]*\)-/)
    expect(c).toMatch(/^\(Super[^ )]*\) Tj$/m)
  })

  it('wraps at maxWidth in document units', () => {
    const doc = createPdf({ ...FIXED, unit: 'mm' })
    text(doc, 'aaa aaa', 0, 10, { maxWidth: getTextWidth(doc, 'aaa aaa') })
    expect(content(doc).match(/Tj/g)).toHaveLength(1)
    text(doc, 'aaa aaa', 0, 30, { maxWidth: getTextWidth(doc, 'aaa aaa') * 0.9 })
    expect(content(doc).match(/Tj/g)).toHaveLength(3)
  })

  it('offsets rotated baselines along the rotated axis', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    text(doc, 'x', 100, 100, { angle: 60, baseline: 'top' })
    const asc = 718 * 16 / 1000
    const x = 100 + asc * Math.sin(Math.PI / 3)
    const y = 841.89 - 100 - asc * Math.cos(Math.PI / 3)
    expect(content(doc)).toContain(`${num(x)} ${num(y)} Tm`)
  })

  it('emits stroke state only for stroking rendering modes', () => {
    const modes = ['fill', 'stroke', 'fillThenStroke', 'invisible', 'fillAndAddForClipping', 'strokeAndAddPathForClipping', 'fillThenStrokeAndAddToPathForClipping', 'addToPathForClipping'] as const
    modes.forEach((m, i) => {
      const doc = createPdf({ ...FIXED, unit: 'pt' })
      setLineWidth(doc, 3)
      text(doc, 'x', 0, 10, { renderingMode: m })
      const c = content(doc)
      expect(c.includes('3 w'), m).toBe([1, 2, 5, 6].includes(i))
      if (i > 0) expect(c).toContain(`${i} Tr`)
    })
  })
})

describe('fonts', () => {
  it('uses the right AFM table for every face (Adobe AFM widths of "W" and "a")', () => {
    const doc = createPdf({ unit: 'pt' })
    const w = (fam: string, style: string, s: string): number => { setFont(doc, fam, style); return getTextWidth(doc, s, { fontSize: 1000 }) }
    expect(w('times', 'normal', 'W')).toBe(944)
    expect(w('times', 'bold', 'W')).toBe(1000)
    expect(w('times', 'italic', 'W')).toBe(833)
    expect(w('times', 'bolditalic', 'W')).toBe(889)
    expect(w('times', 'normal', 'a')).toBe(444)
    expect(w('helvetica', 'bold', 'a')).toBe(556)
    expect(w('courier', 'bold', 'a')).toBe(600)
    expect(w('symbol', 'normal', 'a')).toBe(631)
    expect(w('zapfdingbats', 'normal', 'a')).toBe(789)
    expect(w('zapfdingbats', 'normal', ' ')).toBe(278)
  })

  it('normalises style spellings and weights', () => {
    const doc = createPdf()
    const id = (style: string | undefined, weight?: string | number): string => { setFont(doc, 'Times', style, weight); return getFont(doc).id }
    expect(id('')).toBe('Times-Roman')
    expect(id('Bold Italic')).toBe('Times-BoldItalic')
    expect(id('italicbold')).toBe('Times-BoldItalic')
    expect(id(undefined, 600)).toBe('Times-Bold')
    expect(id(undefined, 599)).toBe('Times-Roman')
    expect(id('italic', 'bold')).toBe('Times-BoldItalic')
    expect(id(undefined, 'normal')).toBe('Times-Roman')
    expect(getFont(doc).family).toBe('times')
  })

  it('maps WinAnsi boundaries exactly', () => {
    expect([0x1f, 0x20, 0x7e, 0x7f, 0x9f, 0xa0, 0xff, 0x100].map(winAnsiCode)).toEqual([-1, 0x20, 0x7e, -1, -1, 0xa0, 0xff, -1])
  })

  it('passes byte codes 0x20–0xFF through for Symbol and replaces others', () => {
    const warn = vi.fn()
    const doc = createPdf({ ...FIXED, onWarning: warn })
    setFont(doc, 'symbol')
    text(doc, ' \xff\x1fĀ', 0, 10)
    expect(content(doc)).toContain('( \xff??) Tj')
    expect(warn).toHaveBeenCalledTimes(2)
  })
})

describe('output assembly', () => {
  it('joins several hook entries without separators and writes all info keys', () => {
    const doc = createPdf(FIXED)
    useHookForTests(doc, (ctx) => {
      ctx.catalog.push('/A 1', '/B 2')
      ctx.pageEntries[0]?.push('/C 3', '/D 4')
      ctx.trailer.push('/E 5', '/F 6')
    })
    const s = Buffer.from(toBytes(createPdfWithProps(doc))).toString('latin1')
    expect(s).toContain('/A 1/B 2>>')
    expect(s).toContain('/C 3/D 4>>')
    expect(s).toContain('/E 5/F 6>>')
    for (const k of ['Title', 'Subject', 'Author', 'Keywords', 'Creator']) expect(s).toContain(`/${k}(${k.toLowerCase()})`)
  })
})

function createPdfWithProps(doc: ReturnType<typeof createPdf>): ReturnType<typeof createPdf> {
  doc._.props = { title: 'title', subject: 'subject', author: 'author', keywords: 'keywords', creator: 'creator' }
  return doc
}

describe('deflate output lock', () => {
  // Byte-exact output for fixed inputs: any change to match finding, block choice or Huffman coding
  // changes these digests. Update only together with a CHANGELOG entry.
  const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex').slice(0, 16)
  const enc = (s: string): Uint8Array => new TextEncoder().encode(s)
  const rnd = (n: number, seed: number): Uint8Array => {
    const out = new Uint8Array(n)
    let x = seed
    for (let i = 0; i < n; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; out[i] = x & 255 }
    return out
  }
  const skewed = (): Uint8Array => {
    const parts: number[] = []
    for (let s = 0, a = 1, b = 1; s < 24; s++, [a, b] = [b, a + b]) for (let i = 0; i < Math.min(a, 3000); i++) parts.push((s * 7 + i % 3) & 255)
    return Uint8Array.from(parts)
  }
  const inputs: Record<string, Uint8Array> = {
    empty: new Uint8Array(0),
    one: Uint8Array.of(7),
    text: enc('BT /F1 12 Tf 1 0 0 1 72 720 Tm (Hello, world) Tj ET\n'.repeat(40)),
    random: rnd(4000, 1),
    mixed: (() => { const r = rnd(70000, 9); return r.map((v, i) => (v % 3 === 0 ? v : 97 + (i % 5))) })(),
    runs: new Uint8Array(600).fill(65),
    skewed: skewed(),
  }
  it('produces the locked bytes at levels 1, 6 and 9', () => {
    const got: Record<string, string> = {}
    for (const [k, v] of Object.entries(inputs)) for (const level of [1, 6, 9]) got[`${k}@${level}`] = `${deflate(v, { level }).length}:${sha(deflate(v, { level }))}`
    expect(got).toMatchSnapshot()
  })
})
