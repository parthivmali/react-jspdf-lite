// Browser-safe checks of generated PDFs: no Node APIs (no Buffer, fs, zlib). pdf.js is loaded lazily so
// importing this file never pulls it in outside the browser.

/** True in a real browser page (Vitest browser mode), false in the Node suite. */
export const inBrowser = typeof window !== 'undefined' && typeof document !== 'undefined'

/** Decodes bytes as latin1 (one char per byte), which keeps byte offsets equal to string indices. */
export function latin1(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return s
}

/** Validates header, xref offsets ("n 0 obj" at each in-use offset), trailer and %%EOF. */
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

/** Inflates zlib data with the browser's native DecompressionStream. */
export async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Returns the page content streams (FlateDecode inflated natively) and whether each was compressed. */
export async function contentStreams(bytes: Uint8Array): Promise<{ text: string; compressed: boolean }[]> {
  const s = latin1(bytes)
  const out: { text: string; compressed: boolean }[] = []
  const re = /<<([^>]*?)\/Length (\d+)>>\nstream\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const dict = m[1] ?? ''
    if (dict.includes('/Subtype') || dict.includes('/Type')) continue
    const start = m.index + m[0].length
    const data = bytes.subarray(start, start + Number(m[2]))
    const compressed = dict.includes('/FlateDecode')
    out.push({ text: latin1(compressed ? await inflate(data) : data), compressed })
  }
  return out
}

/** SHA-256 of the bytes as lowercase hex, via Web Crypto. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice()))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

export interface PdfJsPage { text: string; width: number; height: number; items: { str: string; x: number; y: number }[] }

type PdfJs = typeof import('pdfjs-dist')
let pdfjs: Promise<PdfJs> | undefined
function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([lib, worker]) => {
    // pdf.js parses in its own Web Worker; point it at the worker file Vite serves.
    lib.GlobalWorkerOptions.workerSrc = worker.default
    return lib
  })
  return pdfjs
}

/** Parses the PDF with pdf.js (in its worker) and returns per-page text, sizes and the document info. */
export async function readWithPdfJs(bytes: Uint8Array): Promise<{ pages: PdfJsPage[]; info: Record<string, unknown> }> {
  const lib = await loadPdfJs()
  const task = lib.getDocument({ data: bytes.slice(), disableFontFace: true, useSystemFonts: false, verbosity: 0 })
  const pdf = await task.promise
  try {
    const pages: PdfJsPage[] = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const vp = page.getViewport({ scale: 1 })
      const tc = await page.getTextContent()
      const items = tc.items.flatMap((it) => ('str' in it ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number }] : []))
      pages.push({ text: items.map((it) => it.str).join(''), width: vp.width, height: vp.height, items })
    }
    const meta = await pdf.getMetadata()
    return { pages, info: meta.info as Record<string, unknown> }
  } finally {
    await task.destroy()
  }
}

/** Structural check plus pdf.js parse: the full validation every browser-made PDF goes through. */
export async function validate(bytes: Uint8Array): Promise<{ pages: PdfJsPage[]; info: Record<string, unknown> }> {
  checkStructure(bytes)
  return readWithPdfJs(bytes)
}
