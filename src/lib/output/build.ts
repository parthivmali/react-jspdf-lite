import { hash128 } from '../codec/hash.js'
import type { OutputContext, PdfDocument } from '../core/document.js'
import { latin1, name, num, pdfDate, textString } from '../pdf/syntax.js'
import { concat, PdfWriter } from '../pdf/writer.js'

const PRODUCER = 'jspdf-lite'

/**
 * Deterministic file identifier: a hash of what the document contains (pages, sizes, metadata),
 * so identical input gives byte-identical output (§9.1 #11). Known before any object is written,
 * which encryption needs for key derivation.
 */
function contentId(doc: PdfDocument): string {
  const s = doc._
  const parts: string[] = [s.version, JSON.stringify(s.props), s.language ?? '', s.totalPagesAlias ?? '']
  // Hash the page chunks directly: joining every page up front would hold the whole document twice.
  for (const p of s.pages) {
    parts.push(`${p.width}x${p.height}`)
    for (const c of p.content) parts.push(c)
  }
  for (const k of s.resources.keys()) parts.push(k)
  return hash128(parts)
}

/** Assembles the PDF file as byte chunks. The document can still be modified and written again. */
export function buildChunks(doc: PdfDocument): Uint8Array[] {
  const s = doc._
  const fileId = s.fileId ?? contentId(doc)
  const w = new PdfWriter(s.version, s.compress)
  const catalogRef = w.alloc()
  const pagesRef = w.alloc()
  const resourcesRef = w.alloc()
  const infoRef = w.alloc()
  const pageRefs = s.pages.map(() => w.alloc())

  const ctx: OutputContext = {
    w,
    doc,
    pageRefs,
    catalog: [],
    pageEntries: s.pages.map(() => []),
    trailer: [],
    fileId,
    str: (_n, v) => textString(v),
    bytes: (_n, d) => d,
  }
  // Feature hooks run first: they may add resources, catalog entries, page entries or encryption.
  for (const hook of s.hooks.values()) hook(ctx)

  // Shared resources, grouped by category.
  const groups = new Map<string, string[]>()
  for (const r of s.resources.values()) {
    const ref = r.write(ctx)
    let g = groups.get(r.category)
    if (!g) groups.set(r.category, (g = []))
    g.push(`${name(r.name)} ${ref} 0 R`)
  }
  let res = ''
  for (const [cat, entries] of groups) res += `/${cat}<<${entries.join('')}>>`
  w.object(resourcesRef, `<<${res}>>`)

  // Pages and their content streams.
  const total = String(s.pages.length)
  const alias = s.totalPagesAlias
  s.pages.forEach((p, i) => {
    const contentRef = w.alloc()
    // Joined just in time, one page at a time, so only one page's text is held as a single string.
    let content = p.content.join('')
    if (alias !== undefined) content = content.split(alias).join(total)
    w.stream(contentRef, '', ctx.bytes(contentRef, latin1(content)))
    const extra = (ctx.pageEntries[i] as string[]).join('')
    w.object(pageRefs[i] as number, `<</Type/Page/Parent ${pagesRef} 0 R/MediaBox[0 0 ${num(p.width)} ${num(p.height)}]/Resources ${resourcesRef} 0 R/Contents ${contentRef} 0 R${extra}>>`)
  })
  w.object(pagesRef, `<</Type/Pages/Kids[${pageRefs.map((r) => `${r} 0 R`).join(' ')}]/Count ${s.pages.length}>>`)

  // Document information.
  const props = s.props
  // No creation date unless one was set: output must not depend on the clock (§9.1 #11).
  let info = `/Producer${ctx.str(infoRef, PRODUCER)}`
  if (s.creationDate) info += `/CreationDate${ctx.str(infoRef, pdfDate(s.creationDate))}`
  const fields: [string, string | undefined][] = [
    ['Title', props.title], ['Subject', props.subject], ['Author', props.author], ['Keywords', props.keywords], ['Creator', props.creator],
  ]
  for (const [k, v] of fields) if (v !== undefined) info += `/${k}${ctx.str(infoRef, v)}`
  w.object(infoRef, `<<${info}>>`)

  const lang = s.language === undefined ? '' : `/Lang${ctx.str(catalogRef, s.language)}`
  w.object(catalogRef, `<</Type/Catalog/Pages ${pagesRef} 0 R${lang}${ctx.catalog.join('')}>>`)

  return w.finish(catalogRef, infoRef, `/ID[<${fileId}><${fileId}>]${ctx.trailer.join('')}`)
}

/**
 * Writes the document and returns the PDF file as bytes. The array is backed by a fresh
 * `ArrayBuffer`, so it can be passed straight to `new Response(bytes)` or `new Blob([bytes])`.
 */
export function toBytes(doc: PdfDocument): Uint8Array<ArrayBuffer> {
  return concat(buildChunks(doc))
}

/** Writes the document and returns the PDF file as an `ArrayBuffer`. */
export function toArrayBuffer(doc: PdfDocument): ArrayBuffer {
  return toBytes(doc).buffer
}

/** Writes the document as a `Blob` of type `application/pdf` (browsers, Node ≥ 18, Deno, Bun). */
export function toBlob(doc: PdfDocument): Blob {
  return new Blob(buildChunks(doc) as BlobPart[], { type: 'application/pdf' })
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Base64-encodes bytes (no line breaks). */
export function base64(bytes: Uint8Array): string {
  const parts: string[] = []
  let out = ''
  let i = 0
  for (; i + 2 < bytes.length; i += 3) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8) | (bytes[i + 2] as number)
    out += B64.charAt(n >> 18) + B64.charAt((n >> 12) & 63) + B64.charAt((n >> 6) & 63) + B64.charAt(n & 63)
    // Flush periodically so very large files do not build one huge rope.
    if (out.length > 65536) { parts.push(out); out = '' }
  }
  const rest = bytes.length - i
  if (rest > 0) {
    const n = ((bytes[i] as number) << 16) | (rest === 2 ? (bytes[i + 1] as number) << 8 : 0)
    out += B64.charAt(n >> 18) + B64.charAt((n >> 12) & 63) + (rest === 2 ? B64.charAt((n >> 6) & 63) : '=') + '='
  }
  parts.push(out)
  return parts.join('')
}

/**
 * Writes the document as a `data:application/pdf;base64,…` URI.
 * @param filename optional name embedded as a `filename=` parameter (used by some viewers).
 */
export function toDataUri(doc: PdfDocument, filename?: string): string {
  const fn = filename === undefined ? '' : `;filename=${encodeURIComponent(filename)}`
  return `data:application/pdf${fn};base64,${base64(toBytes(doc))}`
}
