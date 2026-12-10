// Test helpers: independent checks of generated PDFs (structure, pdf.js parsing, Poppler pdftotext).
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { inflateSync } from 'node:zlib'

export const OUTPUT_DIR = path.resolve(import.meta.dirname, '..', 'output')

const latin1 = (b: Uint8Array): string => Buffer.from(b).toString('latin1')

/** Validates header, xref offsets, trailer and EOF. Returns the parsed object offsets. */
export function checkStructure(bytes: Uint8Array): { objects: number; size: number } {
  const s = latin1(bytes)
  if (!/^%PDF-1\.\d\n/.test(s)) throw new Error('bad header')
  if (!s.endsWith('%%EOF\n')) throw new Error('missing %%EOF')
  const sx = /startxref\n(\d+)\n%%EOF\n$/.exec(s)
  if (!sx) throw new Error('missing startxref')
  const xrefAt = Number(sx[1])
  if (!s.startsWith('xref\n', xrefAt)) throw new Error('startxref does not point at xref')
  const head = /^xref\n0 (\d+)\n/.exec(s.slice(xrefAt))
  if (!head) throw new Error('bad xref header')
  const count = Number(head[1])
  let at = xrefAt + head[0].length
  let inUse = 0
  for (let i = 0; i < count; i++) {
    const entry = s.slice(at, at + 20)
    if (!/^\d{10} \d{5} [nf] \n$/.test(entry)) throw new Error(`bad xref entry ${i}: ${JSON.stringify(entry)}`)
    if (entry[17] === 'n') {
      const off = Number(entry.slice(0, 10))
      if (!s.startsWith(`${i} 0 obj\n`, off)) throw new Error(`object ${i} not at offset ${off}`)
      inUse++
    }
    at += 20
  }
  const trailer = /trailer\n<<\/Size (\d+)\/Root \d+ 0 R\/Info \d+ 0 R/.exec(s.slice(at))
  if (!trailer || Number(trailer[1]) !== count) throw new Error('trailer /Size mismatch')
  return { objects: inUse, size: count }
}

/** Returns the decoded content streams of all pages (decompressing FlateDecode). */
export function contentStreams(bytes: Uint8Array): string[] {
  const s = latin1(bytes)
  const out: string[] = []
  const re = /<<([^>]*?)\/Length (\d+)>>\nstream\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length
    const data = bytes.subarray(start, start + Number(m[2]))
    const dict = m[1] ?? ''
    if (dict.includes('/Subtype') || dict.includes('/Type')) continue
    out.push(latin1(dict.includes('/FlateDecode') ? inflateSync(data) : data))
  }
  return out
}

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')
let pdfjs: Promise<PdfJs> | undefined
function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= import('pdfjs-dist/legacy/build/pdf.mjs')
  return pdfjs
}

/** Parses the PDF with pdf.js and returns per-page text, page sizes and document info. */
export async function readWithPdfJs(bytes: Uint8Array): Promise<{
  pages: { text: string; width: number; height: number; items: { str: string; x: number; y: number; width: number }[] }[]
  info: Record<string, unknown>
}> {
  const lib = await loadPdfJs()
  const task = lib.getDocument({ data: bytes.slice(), disableFontFace: true, useSystemFonts: false, verbosity: 0 })
  const pdf = await task.promise
  const pages = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const items = tc.items.flatMap((it) => ('str' in it ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number, width: it.width }] : []))
    pages.push({ text: items.map((it) => it.str).join(''), width: vp.width, height: vp.height, items })
  }
  const meta = await pdf.getMetadata()
  await task.destroy()
  return { pages, info: meta.info as Record<string, unknown> }
}

let hasPdftotext: boolean | undefined
/** Extracts text with Poppler's pdftotext when installed, otherwise returns null. */
export function pdftotext(bytes: Uint8Array, name: string): string | null {
  hasPdftotext ??= spawnSync('pdftotext', ['-v']).status === 0
  if (!hasPdftotext) return null
  const file = writeOutput(name, bytes)
  return execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', file, '-'], { encoding: 'utf8' })
}

/** Writes a file to the ignored tests/output folder and returns its path. */
export function writeOutput(name: string, bytes: Uint8Array): string {
  mkdirSync(OUTPUT_DIR, { recursive: true })
  const file = path.join(OUTPUT_DIR, name)
  writeFileSync(file, bytes)
  return file
}

/** Deterministic options for byte-exact tests. */
export const FIXED = { creationDate: new Date(Date.UTC(2026, 10, 30, 12, 0, 0)), fileId: '0123456789abcdef0123456789abcdef' } as const

/**
 * Full mode (§14): JSPDF_LITE_FULL=1 runs full-size inputs (CI nightly and before release); the default
 * suite uses smaller sizes that still exercise the same code paths, so it stays fast (and mutation
 * testing can run it thousands of times).
 */
export const FULL = process.env['JSPDF_LITE_FULL'] === '1'
