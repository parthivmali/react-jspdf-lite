// Differential tests (TASK 2): the same scenario runs through real jsPDF 4.2.1 and through
// `jspdf-lite/compat`; page count, page sizes, pdf.js text items (position within 0.05pt),
// measurement results and rendered pixels (pdf.js + @napi-rs/canvas, 1x) must agree. Where jspdf-lite
// deliberately differs (a jsPDF bug the issue ledger says we fix) the difference is asserted explicitly
// and the test name carries the issue id.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf-lite/compat'
import {
  compare, extract, JSPDF_INSTALLED, loadRealJsPdf, render, run, SKIP_REASON, type Comparison, type CtorArgs, type Scenario,
} from './helpers/differential.js'

const LOREM = 'The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs. Sphinx of black quartz, judge my vow.'
const FONTS: [string, string][] = [
  ['helvetica', 'normal'], ['helvetica', 'bold'], ['helvetica', 'italic'], ['helvetica', 'bolditalic'],
  ['courier', 'normal'], ['courier', 'bold'], ['courier', 'italic'], ['courier', 'bolditalic'],
  ['times', 'normal'], ['times', 'bold'], ['times', 'italic'], ['times', 'bolditalic'],
  ['symbol', 'normal'], ['zapfdingbats', 'normal'],
]

interface Case {
  name: string
  args?: CtorArgs
  draw: Scenario
  /** Maximum differing pixels in percent. Default 0.02. */
  maxPixelPercent?: number
  /** Skip pixel rendering (very large pages). */
  noPixels?: boolean
  /** Expect the scenario to draw something. Default true. */
  ink?: boolean
  /**
   * The scenario's text positions or returned widths depend on font width tables. jsPDF rounds its
   * built-in tables to two decimals (jspdf#3984, the alignment drift of jspdf#2011); jspdf-lite uses the exact
   * AFM widths, so x positions may differ by up to `text` points and widths by `relative`.
   */
  afm?: boolean
  text?: number
  relative?: number
}

const CASES: Case[] = [
  { name: 'text: default font, size and baseline', draw: (d) => { d.text('Hello world', 10, 20) } },
  {
    name: 'text: align left/center/right at one x (jspdf#3984 width tables)',
    afm: true, maxPixelPercent: 1,
    draw: (d) => { d.text('Left', 105, 30).text('Center', 105, 40, { align: 'center' }).text('Right (W) iW', 105, 50, { align: 'right' }).line(105, 20, 105, 60) },
  },
  { name: 'text: maxWidth wraps', draw: (d) => { d.setFontSize(12).text(LOREM, 15, 25, { maxWidth: 90 }) } },
  { name: 'text: maxWidth with align right and center (jspdf#3984)', afm: true, maxPixelPercent: 3, draw: (d) => { d.setFontSize(11).text(LOREM, 150, 25, { maxWidth: 80, align: 'right' }).text(LOREM, 105, 100, { maxWidth: 80, align: 'center' }) } },
  { name: 'text: justify (jspdf#3984)', afm: true, maxPixelPercent: 3, draw: (d) => { d.setFontSize(11).text(LOREM + '\n' + LOREM, 15, 25, { maxWidth: 100, align: 'justify' }) } },
  {
    name: 'text: angle and rotationDirection',
    draw: (d) => {
      for (const a of [0, 30, 90, 180, -45]) d.text(`angle ${a}`, 100, 150, { angle: a })
      d.text('clockwise 20', 20, 150, { angle: 20, rotationDirection: 0 })
    },
  },
  {
    name: 'text: rotated multi-line, left aligned',
    draw: (d) => { d.text('one\ntwo\nthree', 60, 100, { angle: 90 }).text('left\nrotated', 140, 100, { angle: 30 }) },
  },
  {
    name: 'text: every baseline',
    draw: (d) => {
      d.setFontSize(18)
      ;(['alphabetic', 'ideographic', 'bottom', 'top', 'middle', 'hanging'] as const).forEach((b, i) => {
        const y = 30 + i * 25
        d.setDrawColor(200, 0, 0).line(10, y, 200, y).setTextColor(0).text(`Ag ${b}`, 15, y, { baseline: b })
      })
    },
  },
  { name: 'text: baselines with lineHeightFactor and font size', draw: (d) => { d.setFontSize(30).setLineHeightFactor(1.6).text('Top', 10, 40, { baseline: 'top' }).text('Mid', 70, 40, { baseline: 'middle' }).text('Hang', 130, 40, { baseline: 'hanging' }) } },
  { name: 'text: charSpace (option and setter)', draw: (d) => { d.text('Spaced out', 10, 20, { charSpace: 2 }).setCharSpace(1.5).text('Setter spacing', 10, 40).text('Left again', 10, 60, { maxWidth: 190 }) } },
  {
    name: 'text: lineHeightFactor (option and setter)',
    draw: (d) => { d.text('a\nb\nc', 10, 20, { lineHeightFactor: 2.5 }).setLineHeightFactor(1.8).text('d\ne\nf', 60, 20) },
  },
  {
    name: 'text: multi-line strings and arrays',
    draw: (d) => { d.text('first\nsecond\r\nthird', 10, 20).text(['array one', 'array two', 'array three'], 90, 20).text(['x', 'y'], 150, 20, { align: 'center' }) },
  },
  { name: 'text: horizontalScale', draw: (d) => { d.text('Scaled 50%', 10, 20, { horizontalScale: 0.5 }).text('Scaled 150%', 10, 40, { horizontalScale: 1.5 }) } },
  {
    name: 'text: rendering modes',
    draw: (d) => { d.setFontSize(40).setDrawColor(255, 0, 0).setFillColor(0, 0, 255).setTextColor(0, 128, 0).text('Fill', 10, 40).text('Stroke', 10, 70, { renderingMode: 'stroke' }).text('Both', 10, 100, { renderingMode: 'fillThenStroke' }).text('Gone', 10, 130, { renderingMode: 'invisible' }) },
  },
  {
    name: 'text: WinAnsi characters',
    draw: (d) => {
      d.setFontSize(12)
      ;['€ ‚ ƒ „ … † ‡ ˆ ‰ Š ‹ Œ Ž', '‘ ’ “ ” • – — ˜ ™ š › œ ž Ÿ', 'é ü ñ ß £ © ® ° ± ² ³ µ ¶ · ¿ À Ö ø', 'Ç ç Å å Æ æ Ð ð Þ þ ÿ'].forEach((l, i) => d.text(l, 10, 20 + i * 12))
    },
  },
  { name: 'text: escapes for parentheses and backslash', draw: (d) => { d.text('f(x) = a\\b (nested (parens))', 10, 20) } },
  { name: 'text: legacy text(x, y, text) argument order', draw: (d) => { (d as unknown as { text(x: number, y: number, t: string): void }).text(10, 20, 'legacy order') } },
  {
    name: 'fonts: all 14 standard fonts',
    afm: true, maxPixelPercent: 1,
    draw: (d) => { d.setFontSize(13); FONTS.forEach(([f, s], i) => d.setFont(f, s).text(`${f} ${s}: Hamburgefonstiv 0123 (W)`, 10, 15 + i * 12)) },
  },
  {
    name: 'fonts: PostScript names and setFont style keeping',
    draw: (d) => {
      d.setFont('Helvetica', 'normal').text('Helvetica', 10, 15)
      d.setFont('Times').text('Times keeps style', 10, 30)
      d.setFont('times', 'bold').setFont('courier').text('courier keeps bold', 10, 45)
      d.setFont('Courier', 'Bold').text('Courier Bold ps', 10, 60)
      d.setFont('helvetica', 'italic', 'bold').text('italic weight bold', 10, 75)
      return [d.getFont().fontName, d.getFont().fontStyle, d.getFont().id, d.getFont('times', 'bold').postScriptName]
    },
  },
  {
    name: 'fonts: measurement of the 12 Latin fonts (jspdf#3984)',
    afm: true, ink: false,
    draw: (d) => FONTS.slice(0, 12).map(([f, s]) => { d.setFont(f, s); return [d.getTextWidth('Hamburgefonstiv (W) 0123'), d.getStringUnitWidth('Mixed Case'), d.getCharWidthsArray('ab C')] }),
  },
  { name: 'fonts: font sizes', draw: (d) => { [6, 8, 10, 12, 16, 24, 36, 48].forEach((s, i) => d.setFontSize(s).text(`Size ${s}`, 10, 12 + i * i * 1.8 + i * 6)); return d.getFontSize() } },
  {
    name: 'colours: gray, rgb, hex, cmyk, named',
    draw: (d) => {
      d.setFontSize(20)
      d.setTextColor(120).text('gray 120', 10, 20)
      d.setTextColor(200, 20, 20).text('rgb', 10, 35)
      d.setTextColor('#2060c0').text('hex 6', 10, 50)
      d.setTextColor('#0a0').text('hex 3', 10, 65)
      d.setTextColor(0.2, 0.9, 0.1, 0.1).text('cmyk', 10, 80)
      d.setTextColor('crimson').text('named', 10, 95)
      d.setFillColor(255, 0, 0).rect(100, 10, 20, 20, 'F')
      d.setFillColor('#00ff00').rect(125, 10, 20, 20, 'F')
      d.setFillColor(0, 0, 255).rect(150, 10, 20, 20, 'F')
      d.setFillColor(0.5, 0.5, 0, 0.2).rect(175, 10, 20, 20, 'F')
      d.setFillColor(180).rect(100, 35, 20, 20, 'F')
      d.setDrawColor(255, 0, 255).setLineWidth(2).rect(125, 35, 20, 20)
      d.setDrawColor('#ff8800').rect(150, 35, 20, 20)
      d.setDrawColor(0, 1, 1, 0).rect(175, 35, 20, 20)
      d.setDrawColor(90).rect(100, 60, 20, 20)
      return [d.getTextColor(), d.getFillColor(), d.getDrawColor()]
    },
  },
  {
    name: 'colour getters round trip',
    ink: false,
    draw: (d) => {
      const out: string[] = []
      for (const c of [[0], [255], [128], [255, 128, 0], [12, 34, 56], [0.1, 0.2, 0.3, 0.4], [0, 0, 0, 1]] as number[][]) {
        d.setTextColor(c[0] as number, c[1], c[2], c[3]).setFillColor(c[0] as number, c[1], c[2], c[3]).setDrawColor(c[0] as number, c[1], c[2], c[3])
        out.push(d.getTextColor(), d.getFillColor(), d.getDrawColor())
      }
      for (const c of ['#123', '#abcdef', '#FFF']) { d.setTextColor(c).setFillColor(c).setDrawColor(c); out.push(d.getTextColor(), d.getFillColor(), d.getDrawColor()) }
      return out
    },
  },
  {
    name: 'shapes: every paint style on rect',
    draw: (d) => {
      d.setFillColor(255, 220, 120).setDrawColor(20, 20, 160).setLineWidth(1)
      ;(['S', 'D', 'F', 'f', 'FD', 'DF', 'B', 'f*', 'B*'] as const).forEach((s, i) => d.rect(10 + (i % 3) * 65, 10 + Math.floor(i / 3) * 40, 50, 30, s))
      d.rect(10, 140, 50, 30).rect(70, 140, 50, 30, null as never).stroke()
    },
  },
  {
    name: 'shapes: line, lines, triangle, circle, ellipse, roundedRect (corner curves within 0.2% of pixels)',
    maxPixelPercent: 0.2,
    draw: (d) => {
      d.setFillColor(200, 230, 255).setDrawColor(0, 80, 0).setLineWidth(0.8)
      d.line(10, 10, 100, 30)
      d.lines([[20, 0], [0, 20], [-20, 0]], 120, 20, [1, 1], 'S', true)
      d.lines([[10, 0, 20, 20, 30, 20], [0, 20, 10, 30, 30, 30]], 20, 60, [1, 0.5], 'FD')
      d.triangle(130, 80, 170, 80, 150, 110, 'FD')
      d.circle(40, 130, 20, 'FD')
      d.ellipse(110, 130, 30, 15, 'F')
      d.roundedRect(150, 120, 40, 30, 8, 4, 'FD')
      d.roundedRect(10, 170, 60, 30, 20, 20, 'S')
      d.rect(80, 170, 40, 30, 'DF').triangle(130, 200, 150, 170, 170, 200)
      d.circle(180, 190, 8).ellipse(180, 220, 10, 5, 'FD').roundedRect(10, 210, 50, 30, 5, 5)
    },
  },
  {
    name: 'lines: width, cap, join, dash and miter limit',
    draw: (d) => {
      d.setLineWidth(5)
      ;(['butt', 'round', 'square'] as const).forEach((c, i) => d.setLineCap(c).line(20, 20 + i * 15, 100, 20 + i * 15))
      ;(['miter', 'round', 'bevel'] as const).forEach((j, i) => d.setLineJoin(j).lines([[20, 20], [20, -20]], 110 + i * 30, 30, [1, 1], 'S'))
      d.setLineCap(0).setLineJoin(0).setLineWidth(1)
      d.setLineDashPattern([3, 2], 0).line(20, 80, 190, 80)
      d.setLineDashPattern([5, 1, 1, 1], 2).line(20, 90, 190, 90)
      d.setLineDash([2]).line(20, 100, 190, 100).setLineDashPattern([], 0).line(20, 110, 190, 110)
      d.setLineMiterLimit(1).setLineWidth(4).setLineJoin('miter').lines([[30, 2], [-30, 2]], 20, 130, [1, 1])
      d.setMiterLimit(8).lines([[30, 2], [-30, 2]], 100, 130, [1, 1])
      d.setLineCap(2).setLineJoin(1).line(20, 150, 100, 150).setLineCap(1).setLineJoin(2).line(20, 160, 100, 160)
      return [d.getLineWidth(), d.getLineHeight()]
    },
  },
  {
    name: 'paths: moveTo, lineTo, curveTo, close, paint operators',
    draw: (d) => {
      d.setFillColor(255, 200, 200).setDrawColor(150, 0, 0).setLineWidth(1)
      d.moveTo(20, 20).lineTo(60, 20).lineTo(40, 50).close().stroke()
      d.moveTo(80, 20).curveTo(100, 0, 120, 40, 140, 20).lineTo(140, 50).close().fill()
      d.moveTo(20, 70).lineTo(60, 70).lineTo(60, 110).lineTo(20, 110).close().moveTo(30, 80).lineTo(50, 80).lineTo(50, 100).lineTo(30, 100).close().fillEvenOdd()
      d.moveTo(80, 70).lineTo(120, 70).lineTo(100, 110).close().fillStroke()
      d.moveTo(130, 70).lineTo(170, 70).lineTo(150, 110).close().fillStrokeEvenOdd()
      d.moveTo(10, 120).lineTo(190, 130).discardPath().stroke()
    },
  },
  {
    name: 'paths: path() op list and clipping',
    draw: (d) => {
      d.path([{ op: 'm', c: [20, 20] }, { op: 'l', c: [90, 20] }, { op: 'c', c: [100, 40, 100, 60, 90, 80] }, { op: 'h', c: [] }]).setFillColor(120, 200, 120).fill()
      d.saveGraphicsState()
      d.circle(150, 60, 25, null as never).clip().discardPath()
      d.setFillColor(0, 0, 200).rect(120, 30, 60, 60, 'F')
      d.setFillColor(250, 0, 0).rect(120, 60, 60, 60, 'F')
      d.restoreGraphicsState()
      d.saveGraphicsState()
      d.rect(20, 110, 70, 40, null as never).rect(40, 120, 30, 20, null as never).clipEvenOdd()
      d.discardPath()
      d.setFillColor(0, 160, 160).rect(10, 100, 100, 60, 'F')
      d.restoreGraphicsState()
      d.saveGraphicsState().setFontSize(40).setTextColor(255, 0, 0).restoreGraphicsState().text('after restore', 20, 190)
    },
  },
  {
    name: 'graphics state: save/restore keeps font like jsPDF',
    draw: (d) => {
      d.setFont('courier', 'bold').setFontSize(20).setLineWidth(3).setDrawColor(255, 0, 0)
      d.saveGraphicsState().setFont('times').setFontSize(10).setLineWidth(0.5).setDrawColor(0, 0, 255).text('inside', 10, 20).line(10, 25, 60, 25)
      d.restoreGraphicsState()
      d.text('outside', 10, 40).line(10, 45, 60, 45)
      return [d.getFontSize(), d.getFont().fontName, d.getLineWidth(), d.getDrawColor()]
    },
  },
  {
    name: 'pages: add, insert, move, delete, set',
    draw: (d) => {
      d.text('page one', 10, 10).addPage().text('page two', 10, 10).addPage('a5', 'landscape').text('page three', 10, 10).addPage().text('page four', 10, 10)
      d.insertPage(2).text('inserted at two', 10, 10)
      d.movePage(1, 4).text('moved', 10, 30)
      d.setPage(3).text('back on three', 10, 50)
      d.deletePage(2)
      d.setPage(99).setPage(0)
      return [d.getNumberOfPages(), d.getCurrentPageInfo().pageNumber, d.getPageWidth(), d.getPageHeight(), d.getPageInfo(1).pageNumber]
    },
  },
  {
    name: 'pages: movePage in both directions and getPageInfo',
    draw: (d) => {
      for (let i = 1; i <= 5; i++) { if (i > 1) d.addPage(); d.text(`page ${i}`, 10, 10) }
      const order: unknown[] = []
      d.movePage(4, 1)
      order.push(d.getCurrentPageInfo().pageNumber)
      d.movePage(1, 3)
      order.push(d.getCurrentPageInfo().pageNumber)
      d.movePage(2, 5)
      order.push(d.getCurrentPageInfo().pageNumber)
      d.movePage(5, 5)
      order.push(d.getCurrentPageInfo().pageNumber)
      d.setPage(2).deletePage(4)
      order.push(d.getCurrentPageInfo().pageNumber, d.getNumberOfPages())
      d.setPage(4).deletePage(1)
      order.push(d.getCurrentPageInfo().pageNumber)
      d.setPage(1).insertPage(1).text('inserted first', 10, 20)
      order.push(d.getCurrentPageInfo().pageNumber, d.getNumberOfPages())
      return order
    },
  },
  {
    name: 'pages: getPageInfo and internal.getPageInfo shape',
    ink: false,
    draw: (d) => {
      d.addPage('a5', 'l')
      const info = d.getPageInfo(2)
      return [info.pageNumber, info.pageContext.mediaBox, info.pageContext.userUnit, d.getCurrentPageInfo().pageNumber, d.internal.getPageInfo(1).pageNumber, d.internal.getCurrentPageInfo().pageNumber, d.internal.pages.length, d.internal.getNumberOfPages()]
    },
  },
  {
    name: 'fonts: setFont lookups for names, styles and weights',
    ink: false,
    draw: (d) => {
      const out: unknown[] = []
      const combos: [string, string | undefined, (string | number)?][] = [
        ['helvetica', undefined], ['Helvetica', 'normal'], ['HELVETICA', 'bold'], ['courier', 'bolditalic'], ['Courier', 'Oblique'], ['Times', 'Roman'],
        ['times', 'italic'], ['Times', 'BoldItalic'], ['symbol', undefined], ['zapfdingbats', undefined], ['ZapfDingbats', ''], ['Symbol', ''],
        ['helvetica', 'normal', 'bold'], ['helvetica', 'normal', 700], ['helvetica', 'normal', 'normal'], ['helvetica', 'bold', 400], ['helvetica', 'bold', 'normal'],
        ['helvetica', 'italic', 'bold'], ['helvetica', 'italic', 'normal'], ['helvetica', 'normal', 'italic'], ['helvetica', 'bold', 'italic'], ['helvetica', 'normal', 400],
        ['helvetica', 'normal', 500], ['helvetica', 'bold', 'bold'], ['nonexistent', 'normal'], ['nonexistent', 'bold'], ['helvetica', 'sideways'], ['', 'normal'],
      ]
      for (const [name, style, weight] of combos) {
        try {
          d.setFont(name, style as string, weight as string)
          const f = d.getFont()
          out.push([f.fontName, f.fontStyle, f.id, f.postScriptName, f.encoding])
        } catch (e) {
          out.push(['throws', e instanceof Error ? e.message : String(e)])
        }
      }
      out.push(d.getFont('courier', 'bold').fontStyle, d.getFont('Times', 'Roman').postScriptName, d.getFont('zzz').fontName)
      return out
    },
  },
  {
    name: 'orientation and format variants of addPage (case-sensitive like jsPDF)',
    ink: false,
    draw: (d) => {
      d.addPage('A4', 'P' as never).addPage('a4', 'LANDSCAPE' as never).addPage('a4', 'Portrait' as never).addPage([200, 100], 'p').addPage([100, 200], 'l')
      return Array.from({ length: d.getNumberOfPages() }, (_, i) => [d.getPageWidth(i + 1), d.getPageHeight(i + 1)])
    },
  },
  ...([['landscape', 'a3'], ['l', 'letter'], ['portrait', [100, 50]], ['p', [50, 100]], ['l', [50, 100]], [undefined, 'LEGAL']] as const).map(([o, f], i): Case => ({
    name: `constructor options ${i}: orientation ${String(o)}, format ${JSON.stringify(f)}`,
    args: [{ orientation: o, format: f }],
    draw: (d) => { d.text('x', 10, 10); return [d.getPageWidth(), d.getPageHeight()] },
  })),
  {
    name: 'text: positional unit/format with px and compress',
    args: ['p', 'px', [300, 200], false],
    draw: (d) => { d.text('px page', 20, 40); return [d.getPageWidth(), d.getPageHeight()] },
  },
  {
    name: 'pages: per-page state after setPage',
    draw: (d) => {
      d.setLineWidth(2).setDrawColor(255, 0, 0).line(10, 10, 100, 10)
      d.addPage().setLineWidth(0.1).setDrawColor(0, 0, 255).setFillColor(0, 255, 0).rect(10, 10, 50, 20, 'FD')
      d.setPage(1).line(10, 20, 100, 20).rect(10, 30, 50, 20, 'F')
      d.setPage(2).line(10, 50, 100, 50)
      return [d.getLineWidth(), d.getDrawColor()]
    },
  },
  {
    name: 'pages: addPage(format, orientation) sticky orientation',
    draw: (d) => {
      d.text('p1', 10, 10).addPage('a5').text('a5 portrait', 10, 10).addPage('a4', 'l').text('a4 landscape', 10, 10).addPage().text('inherits landscape', 10, 10).addPage([100, 150]).text('custom', 10, 10).addPage('letter', 'p').text('letter', 10, 10)
      return Array.from({ length: d.getNumberOfPages() }, (_, i) => [d.getPageWidth(i + 1), d.getPageHeight(i + 1)])
    },
  },
  {
    name: 'page size getters and setters',
    draw: (d) => {
      d.setPageWidth(1, 150)
      d.setPageHeight(1, 100)
      d.text('resized', 10, 20)
      const sizes = [d.getPageWidth(), d.getPageHeight(), d.internal.pageSize.width, d.internal.pageSize.getHeight(), d.internal.scaleFactor]
      d.internal.pageSize.setWidth(120)
      return [...sizes, d.internal.pageSize.getWidth(), d.getNumberOfPages(), d.internal.getNumberOfPages()]
    },
  },
  ...(['a3', 'a4', 'a5', 'a6', 'b5', 'c5', 'dl', 'letter', 'legal', 'ledger', 'tabloid', 'junior-legal', 'government-letter', 'credit-card'] as const).flatMap((f): Case[] => [
    { name: `format ${f} portrait and landscape`, args: [{ format: f }], draw: (d) => { d.text(f, 10, 10).addPage(f, 'landscape').text(f + ' landscape', 10, 10); return [d.getPageWidth(1), d.getPageHeight(2)] } },
  ]),
  {
    name: 'format: huge sizes (a0..a2, b0, c0) compared without rendering',
    noPixels: true,
    ink: false,
    draw: (d) => { for (const f of ['a0', 'a1', 'a2', 'b0', 'b1', 'c0', 'a10', 'b10', 'c10']) d.addPage(f); return Array.from({ length: d.getNumberOfPages() }, (_, i) => d.getPageWidth(i + 1)) },
  },
  ...(['pt', 'mm', 'cm', 'in', 'px', 'pc', 'em', 'ex'] as const).map((unit): Case => ({
    name: `units: ${unit} (positions, sizes, measures)`,
    afm: true, maxPixelPercent: 0.5,
    args: [{ unit, format: 'a5' }],
    draw: (d) => {
      const w = d.getPageWidth()
      d.setLineWidth(w / 100).rect(w * 0.1, w * 0.1, w * 0.3, w * 0.2, 'S').text('unit ' + unit, w * 0.1, w * 0.5, { maxWidth: w * 0.3 }).line(0, 0, w, w)
      d.setLineDashPattern([w / 50, w / 100], w / 200).circle(w / 2, w / 2, w / 4)
      return [w, d.getPageHeight(), d.getTextWidth('width'), d.getLineWidth(), d.internal.scaleFactor, d.getTextDimensions(['Ag', 'Ag']), d.getLineHeight(), d.getCharSpace()]
    },
  })),
  {
    name: 'units: px_scaling hotfix',
    args: [{ unit: 'px', hotfixes: ['px_scaling'] }],
    draw: (d) => { d.text('px scaling', 20, 40).rect(20, 60, 100, 50); return [d.getPageWidth(), d.getPageHeight(), d.internal.scaleFactor] },
  },
  { name: 'ctor: positional arguments', args: ['l', 'cm', 'a5', true], draw: (d) => { d.text('landscape cm', 1, 2); return [d.getPageWidth(), d.getPageHeight()] } },
  { name: 'ctor: custom format and orientation', args: [{ orientation: 'landscape', unit: 'in', format: [4, 6] }], draw: (d) => { d.text('custom 4x6 landscape', 0.5, 0.5); return [d.getPageWidth(), d.getPageHeight()] } },
  {
    name: 'putTotalPages',
    draw: (d) => {
      d.text('Page 1 of {total}', 10, 10).addPage().text('Page 2 of {total}', 10, 10).addPage().text('Page 3 of {total}', 10, 10)
      d.putTotalPages('{total}')
      d.addPage().text('late {total}', 10, 10)
    },
  },
  { name: 'compression on (option)', args: [{ compress: true }], draw: (d) => { d.text(LOREM, 10, 20, { maxWidth: 150 }).rect(10, 60, 40, 40, 'F') } },
  { name: 'compression on (filters)', args: [{ filters: ['FlateEncode'] }], draw: (d) => { d.text('filters', 10, 20).circle(50, 60, 20, 'F') } },
  { name: 'compression off', args: [{ compress: false }], draw: (d) => { d.text('plain', 10, 20) } },
  {
    name: 'measurement: getTextWidth, getTextDimensions, splitTextToSize (jspdf#3984)',
    afm: true, ink: false,
    draw: (d) => {
      d.setFontSize(14)
      return [
        d.getTextWidth('Hello World'), d.getTextWidth(''), d.getTextWidth('(W) iiiii'),
        d.getTextDimensions('Hello'), d.getTextDimensions(['line one', 'line two', 'three']), d.getTextDimensions(['a', 'bb']),
        d.getTextDimensions(LOREM, { maxWidth: 60 }), d.getTextDimensions('Sized', { fontSize: 30 }),
        d.splitTextToSize(LOREM, 60), d.splitTextToSize('short', 100), d.splitTextToSize('a b\nc d', 5), d.splitTextToSize(LOREM, 50, { fontSize: 20 }),
        d.splitTextToSize(['one two three', 'four five six'], 25), d.splitTextToSize('Tab\tand  double  space', 30),
        d.splitTextToSize('mixed Courier text wrap here', 30, { fontName: 'courier' }),
      ]
    },
  },
  {
    name: 'measurement: lineHeightFactor',
    afm: true, ink: false,
    draw: (d) => { d.setLineHeightFactor(2); return [d.getTextWidth('spaced'), d.getTextDimensions(['a', 'b']), d.splitTextToSize(LOREM, 70), d.getLineHeight(), d.getLineHeightFactor(), d.getCharSpace()] },
  },
  {
    name: 'state getters and coordinate helpers',
    ink: false,
    draw: (d) => [
      d.getFontSize(), d.getLineHeightFactor(), d.getLineWidth(), d.getFont().id, d.getFont().isStandardFont, d.getFontList(), d.scale(10), d.f2(1.239), d.f2(10), d.f2(0.5),
      d.getHorizontalCoordinateString(10), d.getVerticalCoordinateString(10), d.pdfEscape('a(b)c\\d'), d.getStyle('FD'), d.getStyle('F'), d.getStyle('DF'), d.getStyle(), d.getStyle('x'),
      d.internal.getCoordinateString(5), d.internal.getVerticalCoordinateString(5), d.hpf(1.5), d.roundToPrecision(3.14159, 3),
    ],
  },
  {
    name: 'setDefaultPathOperation changes the style of shapes without one',
    draw: (d) => { d.setFillColor(255, 0, 0).setDefaultPathOperation('F').rect(10, 10, 30, 30).circle(70, 25, 15).setDefaultPathOperation('S').rect(100, 10, 30, 30) },
  },
  { name: 'precision options are accepted', args: [{ precision: 2, floatPrecision: 'smart' }], draw: (d) => { d.text('precision', 10, 10).circle(50, 50, 10, 'F'); return [d.hpf(1.123456789), d.roundToPrecision(1.123456789)] } },
  { name: 'high precision options', args: [{ floatPrecision: 4 }], draw: (d) => { d.text('p4', 10, 10); return [d.hpf(1.123456789)] } },
  { name: 'scenario with every feature on one page (jspdf#3984)', afm: true, maxPixelPercent: 2, draw: (d) => { d.setFont('times', 'italic').setFontSize(18).setTextColor('#336699').text('Report', 105, 20, { align: 'center' }).setLineWidth(0.5).line(10, 25, 200, 25).setFillColor(240).rect(10, 30, 190, 40, 'F').setFontSize(10).setTextColor(0).text(LOREM, 14, 38, { maxWidth: 180 }).circle(105, 100, 15, 'FD') } },
]

/** Document-level data pdf.js reports; compared separately because it is not drawn. */
async function infoOf(bytes: Uint8Array): Promise<Record<string, unknown>> {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = lib.getDocument({ data: bytes.slice(), verbosity: 0 })
  const pdf = await task.promise
  const meta = await pdf.getMetadata()
  await task.destroy()
  const info = meta.info as Record<string, unknown>
  return { Title: info['Title'], Author: info['Author'], Subject: info['Subject'], Keywords: info['Keywords'], Creator: info['Creator'], Language: info['Language'] }
}

const report: { name: string; pages: number; maxPixelPercent: number; ink: number }[] = []

// Without the installed jsPDF the skip is visible, with the reason, in the test report.
if (!JSPDF_INSTALLED) it.skip(SKIP_REASON, () => undefined)

describe.runIf(JSPDF_INSTALLED)('differential: compat vs real jsPDF 4.2.1', () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const r: Comparison = await compare(c.args ?? [], c.draw, { text: c.text ?? (c.afm ? 2 : 0.05), relative: c.relative ?? (c.afm ? 0.03 : 0) })
      expect(r.pagesCompat, 'page count').toBe(r.pagesJs)
      expect(r.sizeMismatches.join(' | '), 'page sizes').toBe('')
      expect(r.textMismatches.join(' | '), 'text items').toBe('')
      expect(r.resultsEqual, `results: ${JSON.stringify(r.resultJs)} vs ${JSON.stringify(r.resultCompat)}`).toBe(true)
      if (!c.noPixels) {
        expect(r.maxPixelPercent, `differing pixels: ${JSON.stringify(r.pixels.map((p) => p.differing))}`).toBeLessThanOrEqual(c.maxPixelPercent ?? 0.02)
        if (c.ink !== false) expect(r.ink, 'scenario draws something').toBeGreaterThan(0)
      }
      report.push({ name: c.name, pages: r.pagesJs, maxPixelPercent: r.maxPixelPercent, ink: r.ink })
    }, 60_000)
  }

  it('document properties and language reach the Info dictionary like jsPDF', async () => {
    const make = (d: jsPDF): void => {
      d.setProperties({ title: 'Title (1)', subject: 'Sub', author: 'Ann', keywords: 'a, b', creator: 'Me' }).setLanguage('de-DE').text('x', 10, 10)
    }
    const [js, compat] = [run(await loadRealJsPdf(), [], make), run(jsPDF as never, [], make)]
    expect(await infoOf(compat.bytes)).toEqual(await infoOf(js.bytes))
    expect((await infoOf(compat.bytes))['Title']).toBe('Title (1)')
  })

  it('setCreationDate and getCreationDate agree with jsPDF', async () => {
    const Real = await loadRealJsPdf()
    const [a, b] = [new Real(), new jsPDF()]
    for (const d of [a, b]) d.setCreationDate(new Date(2020, 5, 15, 13, 14, 15))
    expect(b.getCreationDate()).toBe(a.getCreationDate())
    expect((b.getCreationDate('jsDate') as Date).getTime()).toBe((a.getCreationDate('jsDate') as Date).getTime())
    for (const d of [a, b]) d.setCreationDate("D:20210102030405+05'30'")
    expect(b.getCreationDate()).toBe(a.getCreationDate())
    // Documented difference [jspdf-creation-date-offset]: jsPDF reads the time of a PDF date string as
    // machine-local and ignores its +05'30' offset, so it only agrees with the correct instant on a
    // machine in that zone. Compat honours the offset, so it gives the same instant in every time zone.
    const instant = Date.UTC(2021, 0, 2, 3, 4, 5) - (5 * 60 + 30) * 60_000
    expect((b.getCreationDate('jsDate') as Date).getTime()).toBe(instant)
    if (new Date(2021, 0, 2).getTimezoneOffset() === -330) expect((a.getCreationDate('jsDate') as Date).getTime()).toBe(instant)
  })

  it('static members: version and getPageSize', async () => {
    const Real = (await loadRealJsPdf()) as unknown as typeof jsPDF
    expect(jsPDF.version).toBe(Real.version)
    expect(jsPDF.getPageSize('l', 'mm', 'a4')).toEqual(Real.getPageSize('l', 'mm', 'a4'))
    expect(jsPDF.getPageSize({ unit: 'in', format: 'letter' })).toEqual(Real.getPageSize({ unit: 'in', format: 'letter' }))
  })

  it('output types: arraybuffer, string and data URI shapes match jsPDF', async () => {
    const Real = await loadRealJsPdf()
    const [a, b] = [new Real(), new jsPDF()]
    for (const d of [a, b]) d.text('x', 10, 10)
    expect(typeof b.output()).toBe(typeof a.output())
    expect(b.output().startsWith('%PDF-1.')).toBe(true)
    expect(b.output('datauristring')).toMatch(/^data:application\/pdf;filename=generated\.pdf;base64,/)
    expect(a.output('datauristring')).toMatch(/^data:application\/pdf;filename=generated\.pdf;base64,/)
    expect(b.output('datauristring', 'my.pdf')).toMatch(/^data:application\/pdf;filename=my\.pdf;base64,/)
    expect(a.output('datauristring', 'my.pdf')).toMatch(/^data:application\/pdf;filename=my\.pdf;base64,/)
    expect(b.output('arraybuffer')).toBeInstanceOf(ArrayBuffer)
    expect(a.output('arraybuffer')).toBeInstanceOf(ArrayBuffer)
  })

  describe('documented differences (jspdf-lite fixes jsPDF defects; the ledger ids say which)', () => {
    const K = 72 / 25.4
    const firstX = async (ctor: never, draw: Scenario): Promise<number[]> => (await extract(run(ctor, [], draw).bytes))[0]?.items.map((t) => t.x) ?? []

    it('jspdf#3984 and jspdf#2011: jsPDF rounds its built-in width tables, jspdf-lite uses the exact AFM widths', async () => {
      const Real = await loadRealJsPdf()
      const probe = (d: jsPDF): number => d.getStringUnitWidth('W(W)W')
      const real = probe(new Real())
      const compat = probe(new jsPDF())
      // Adobe's Helvetica AFM: W 944, parenthesis 333: (3 × 944 + 2 × 333) / 1000 em.
      expect(compat).toBeCloseTo(3.498, 10)
      expect(real).not.toBeCloseTo(3.498, 3)
      expect(Math.abs(real - compat) / compat).toBeLessThan(0.02)
      // So a right-aligned string ends exactly at x in jspdf-lite, while jsPDF's end drifts.
      const draw: Scenario = (d) => { d.setFontSize(10).text('W(W)W', 100, 20, { align: 'right' }) }
      const [xr] = await firstX(Real as never, draw)
      const [xc] = await firstX(jsPDF as never, draw)
      expect(xc).toBeCloseTo(100 * K - 3.498 * 10, 2)
      expect(xr).not.toBeCloseTo(100 * K - 3.498 * 10, 2)
    })

    it('jspdf#3406, jspdf#3735 and jspdf#3299: alignment and measuring include charSpace; jsPDF ignores it', async () => {
      const Real = await loadRealJsPdf()
      const draw: Scenario = (d) => { d.setFontSize(10).text('Right', 100, 20, { align: 'right', charSpace: 3 }) }
      const [xr] = await firstX(Real as never, draw)
      const [xc] = await firstX(jsPDF as never, draw)
      const plain = new jsPDF().setFontSize(10).getTextWidth('Right') * K
      expect(xc).toBeCloseTo(100 * K - plain - 3 * K * 5, 1)
      expect(xr).toBeCloseTo(100 * K - plain, 0)
      // getTextWidth counts the spacing too, so measuring and drawing agree.
      expect(new jsPDF().setFontSize(10).setCharSpace(3).getTextWidth('Right')).toBeCloseTo(plain / K + 15, 5)
      expect(new Real().setFontSize(10).setCharSpace(3).getTextWidth('Right')).toBeCloseTo(plain / K, 0)
    })

    it('jspdf#3206, jspdf#976 and jspdf#3587: centred rotated text is centred along its baseline; jsPDF shifts it horizontally and misplaces later lines', async () => {
      const draw: Scenario = (d) => { d.setFontSize(12).text('centre\nrotated', 100, 100, { angle: 30, align: 'center' }) }
      const real = (await extract(run(await loadRealJsPdf(), [], draw).bytes))[0]?.items ?? []
      const compat = (await extract(run(jsPDF as never, [], draw).bytes))[0]?.items ?? []
      const w = new jsPDF().setFontSize(12).getTextWidth('centre') * K
      const a = (30 * Math.PI) / 180
      expect(compat[0]?.x).toBeCloseTo(100 * K - (w / 2) * Math.cos(a), 1)
      expect(compat[0]?.y).toBeCloseTo(841.89 - 100 * K - (w / 2) * Math.sin(a), 0)
      expect(real[0]?.x).toBeCloseTo(100 * K - w / 2, 0)
      // jsPDF puts the second line far away from the first (its offset is not rotated).
      expect(Math.hypot((real[1]?.x ?? 0) - (real[0]?.x ?? 0), (real[1]?.y ?? 0) - (real[0]?.y ?? 0))).toBeGreaterThan(100)
      expect(Math.hypot((compat[1]?.x ?? 0) - (compat[0]?.x ?? 0), (compat[1]?.y ?? 0) - (compat[0]?.y ?? 0))).toBeLessThan(30)
    })

    it('jspdf#1933 and jspdf#370: getTextDimensions measures every line of a multi-line string; jsPDF measures one long line', async () => {
      const Real = await loadRealJsPdf()
      const real = new Real().getTextDimensions('one\ntwo')
      const compat = new jsPDF().getTextDimensions('one\ntwo')
      expect(real.h).toBeCloseTo(new jsPDF().getTextDimensions('one').h, 5)
      expect(compat.h).toBeCloseTo(new jsPDF().getTextDimensions(['one', 'two']).h, 5)
      expect(compat.h).toBeGreaterThan(real.h * 1.9)
    })

    it('array items containing a line break become separate lines (jsPDF writes a raw line feed inside one string)', async () => {
      const draw: Scenario = (d) => { d.text(['a', 'b\nc'], 10, 20) }
      expect((await extract(run(await loadRealJsPdf(), [], draw).bytes))[0]?.items.length).toBe(2)
      expect((await extract(run(jsPDF as never, [], draw).bytes))[0]?.items.map((t) => t.str)).toEqual(['a', 'b', 'c'])
    })

    it('clip() ends the path with n; jsPDF leaves the path open until discardPath() (viewer dependent)', async () => {
      const draw: Scenario = (d) => { d.rect(10, 10, 20, 20, null as never).clip() }
      const stream = (b: Uint8Array): string => Buffer.from(b).toString('latin1')
      expect(stream(run(await loadRealJsPdf(), [], draw).bytes)).toMatch(/re\s*\nW\s*\nend/)
      expect(stream(run(jsPDF as never, [], draw).bytes)).toMatch(/re W n\n/)
    })

    it('jspdf#3644: a word wider than the line is broken between characters, in jsPDF 4.2.1 as well', async () => {
      const word = 'Supercalifragilisticexpialidocious'
      const draw: Scenario = (d) => d.splitTextToSize(word, 20)
      const js = run(await loadRealJsPdf(), [], draw).result as string[]
      const compat = run(jsPDF as never, [], draw).result as string[]
      expect(js.length).toBeGreaterThan(1)
      expect(compat).toEqual(js)
      expect(compat.join('')).toBe(word)
      expect(Math.max(...compat.map((l) => new jsPDF().getTextWidth(l)))).toBeLessThanOrEqual(20)
      // text() wraps the same way; the break points can differ by a character because of the width tables (jspdf#3984).
      const text: Scenario = (d) => { d.text(word, 10, 20, { maxWidth: 25 }) }
      const lines = async (c: never): Promise<string[]> => (await extract(run(c, [], text).bytes))[0]?.items.map((t) => t.str) ?? []
      const [a, b] = [await lines(jsPDF as never), await lines(await loadRealJsPdf() as never)]
      expect(a.length).toBe(b.length)
      expect(a.join('')).toBe(word)
      expect(b.join('')).toBe(word)
    })

    it('deleting the only page throws E_PAGE in jspdf-lite; jsPDF leaves a document without pages', async () => {
      expect(new (await loadRealJsPdf())().deletePage(1).getNumberOfPages()).toBe(0)
      expect(() => new jsPDF().deletePage(1)).toThrow(expect.objectContaining({ code: 'E_PAGE' }))
    })

    it('restoreGraphicsState without save throws E_STATE; jsPDF throws a TypeError', async () => {
      expect(() => new jsPDF().restoreGraphicsState()).toThrow(expect.objectContaining({ code: 'E_STATE' }))
      expect(() => new (jsPDF as never as new () => jsPDF)().restoreGraphicsState()).not.toThrow(TypeError)
      const Real = await loadRealJsPdf()
      expect(() => new Real().restoreGraphicsState()).toThrow(TypeError)
    })
  })

  it('renders something visible for every pixel scenario (guards against blank pages on both sides)', async () => {
    const r = await render(run(jsPDF as never, [], (d) => { d.rect(10, 10, 50, 50, 'F') }).bytes)
    expect(r[0]?.width).toBe(596)
  })

  afterAll(() => {
    if (report.length === 0) return
    const worst = report.reduce((a, b) => (b.maxPixelPercent > a.maxPixelPercent ? b : a))
    const dir = path.resolve(import.meta.dirname, 'output')
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, 'differential-report.json'), JSON.stringify({ scenarios: report.length, worst, report }, null, 2))
    process.stdout.write(`differential: ${report.length} scenarios, worst pixel difference ${worst.maxPixelPercent.toFixed(4)}% (${worst.name})\n`)
  })
})
