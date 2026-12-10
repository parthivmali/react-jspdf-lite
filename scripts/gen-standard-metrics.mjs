// Generates src/lib/text/standard-metrics.ts from Adobe's Core 14 AFM files.
//
// Usage: node scripts/gen-standard-metrics.mjs [afmDir]
// Without an argument, the AFM files are taken from the pdfkit@0.13.0 tarball (which ships Adobe's
// unmodified AFMs), downloaded into .compare/afm. Only Adobe's metric data is used — no pdfkit code.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
let afmDir = process.argv[2]
if (!afmDir) {
  const dl = path.join(root, '.compare', 'afm')
  afmDir = path.join(dl, 'package', 'js', 'data')
  if (!fs.existsSync(path.join(afmDir, 'Helvetica.afm'))) {
    fs.mkdirSync(dl, { recursive: true })
    execFileSync('npm', ['pack', 'pdfkit@0.13.0', '--silent'], { cwd: dl, stdio: 'inherit', shell: true })
    execFileSync('tar', ['-xzf', 'pdfkit-0.13.0.tgz'], { cwd: dl, stdio: 'inherit' })
  }
}

// WinAnsiEncoding glyph names for codes 32..255 (ISO 32000-1, Annex D.2). null = undefined code.
const lower = 'agrave aacute acircumflex atilde adieresis aring ae ccedilla egrave eacute ecircumflex edieresis igrave iacute icircumflex idieresis eth ntilde ograve oacute ocircumflex otilde odieresis divide oslash ugrave uacute ucircumflex udieresis yacute thorn ydieresis'
const upper = 'Agrave Aacute Acircumflex Atilde Adieresis Aring AE Ccedilla Egrave Eacute Ecircumflex Edieresis Igrave Iacute Icircumflex Idieresis Eth Ntilde Ograve Oacute Ocircumflex Otilde Odieresis multiply Oslash Ugrave Uacute Ucircumflex Udieresis Yacute Thorn germandbls'
const winAnsi = [
  ...'space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash'.split(' '),
  ...'zero one two three four five six seven eight nine colon semicolon less equal greater question at'.split(' '),
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
  ...'bracketleft backslash bracketright asciicircum underscore grave'.split(' '),
  ...'abcdefghijklmnopqrstuvwxyz'.split(''),
  ...'braceleft bar braceright asciitilde'.split(' '),
  null, // 127
  'Euro', null, 'quotesinglbase', 'florin', 'quotedblbase', 'ellipsis', 'dagger', 'daggerdbl', 'circumflex', 'perthousand',
  'Scaron', 'guilsinglleft', 'OE', null, 'Zcaron', null, null, 'quoteleft', 'quoteright', 'quotedblleft', 'quotedblright',
  'bullet', 'endash', 'emdash', 'tilde', 'trademark', 'scaron', 'guilsinglright', 'oe', null, 'zcaron', 'Ydieresis',
  ...'space exclamdown cent sterling currency yen brokenbar section dieresis copyright ordfeminine guillemotleft logicalnot hyphen registered macron'.split(' '),
  ...'degree plusminus twosuperior threesuperior acute mu paragraph periodcentered cedilla onesuperior ordmasculine guillemotright onequarter onehalf threequarters questiondown'.split(' '),
  ...upper.split(' '),
  ...lower.split(' '),
]
if (winAnsi.length !== 224) throw new Error(`WinAnsi table has ${winAnsi.length} entries, expected 224`)

function readAfm(name) {
  const text = fs.readFileSync(path.join(afmDir, `${name}.afm`), 'latin1')
  const byName = new Map()
  const byCode = new Map()
  const header = {}
  const notices = []
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('C ')) {
      const code = Number(/^C (-?\d+)/.exec(line)[1])
      const wx = Number(/WX (\d+)/.exec(line)[1])
      const n = /N (\S+)/.exec(line)[1]
      byName.set(n, wx)
      if (code >= 0) byCode.set(code, wx)
    } else if (line.startsWith('Notice ')) {
      notices.push(line.slice(7))
    } else {
      const m = /^(Ascender|Descender|CapHeight|XHeight|FontBBox) (.+)$/.exec(line)
      if (m) header[m[1]] = m[2].trim().split(/\s+/).map(Number)
    }
  }
  return { byName, byCode, header, notices }
}

const fonts = {}
const all = ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique', 'Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic', 'Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique', 'Symbol', 'ZapfDingbats']
for (const f of all) fonts[f] = readAfm(f)

function winAnsiWidths(f) {
  return winAnsi.map((g) => {
    if (g === null) return 0
    const w = fonts[f].byName.get(g)
    if (w === undefined) throw new Error(`${f} has no glyph ${g}`)
    return w
  })
}
function builtinWidths(f) {
  const out = []
  for (let c = 32; c < 256; c++) out.push(fonts[f].byCode.get(c) ?? 0)
  return out
}

const tables = {
  helvetica: winAnsiWidths('Helvetica'),
  helveticaBold: winAnsiWidths('Helvetica-Bold'),
  timesRoman: winAnsiWidths('Times-Roman'),
  timesBold: winAnsiWidths('Times-Bold'),
  timesItalic: winAnsiWidths('Times-Italic'),
  timesBoldItalic: winAnsiWidths('Times-BoldItalic'),
  symbol: builtinWidths('Symbol'),
  zapfDingbats: builtinWidths('ZapfDingbats'),
}

// Sanity checks the compact format relies on.
const same = (a, b) => a.every((v, i) => v === b[i])
if (!same(winAnsiWidths('Helvetica-Oblique'), tables.helvetica)) throw new Error('Helvetica-Oblique differs from Helvetica')
if (!same(winAnsiWidths('Helvetica-BoldOblique'), tables.helveticaBold)) throw new Error('Helvetica-BoldOblique differs')
for (const c of ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique']) {
  if (!winAnsiWidths(c).every((w, i) => w === 600 || winAnsi[i] === null)) throw new Error(`${c} is not monospaced 600`)
}

const enc = (arr) => arr.map((w) => {
  if (w < 0 || w >= 36 * 36) throw new Error(`width ${w} out of range`)
  return w.toString(36).padStart(2, '0')
}).join('')

const vertical = (f) => {
  const h = fonts[f].header
  const bbox = h.FontBBox
  return [h.Ascender?.[0] ?? bbox[3], h.Descender?.[0] ?? bbox[1], h.CapHeight?.[0] ?? bbox[3]]
}

const notices = [...new Set(all.flatMap((f) => fonts[f].notices))]

const out = `// GENERATED by scripts/gen-standard-metrics.mjs — do not edit by hand.
//
// Glyph advance widths (1/1000 em) derived from Adobe's Core 14 AFM files. Modified: widths were
// extracted for WinAnsiEncoding codes 32–255 (built-in encoding for Symbol/ZapfDingbats) and
// re-encoded as base-36 pairs. Adobe's notices, retained as the AFM license requires:
//
${notices.map((n) => `//   ${n}`).join('\n')}
//
//   This file and the 14 PostScript(R) AFM files it accompanies may be used, copied, and
//   distributed for any purpose and without charge, with or without modification, provided that
//   all copyright notices are retained; that the AFM files are not distributed without this file;
//   that all modifications to this file or any of the AFM files are prominently noted in the
//   modified file(s); and that this paragraph is not removed.

/** Width tables for codes 32–255: two base-36 digits per code. */
export const WIDTHS: Readonly<Record<string, string>> = {
${Object.entries(tables).map(([k, v]) => `  ${k}: '${enc(v)}',`).join('\n')}
}

/** [ascender, descender, capHeight] in 1/1000 em, per width table. */
export const VERTICAL: Readonly<Record<string, readonly [number, number, number]>> = {
  helvetica: [${vertical('Helvetica')}],
  helveticaBold: [${vertical('Helvetica-Bold')}],
  timesRoman: [${vertical('Times-Roman')}],
  timesBold: [${vertical('Times-Bold')}],
  timesItalic: [${vertical('Times-Italic')}],
  timesBoldItalic: [${vertical('Times-BoldItalic')}],
  courier: [${vertical('Courier')}],
  courierBold: [${vertical('Courier-Bold')}],
  symbol: [${vertical('Symbol')}],
  zapfDingbats: [${vertical('ZapfDingbats')}],
}
`
const dest = path.join(root, 'src', 'lib', 'text', 'standard-metrics.ts')
fs.mkdirSync(path.dirname(dest), { recursive: true })
fs.writeFileSync(dest, out)
console.log(`wrote ${path.relative(root, dest)} (${out.length} bytes)`)
