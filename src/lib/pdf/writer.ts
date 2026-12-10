// Low-level PDF file writer: numbered indirect objects, streams, xref table and trailer.
// Output is a list of byte chunks; the document is never held as one giant string (jsPDF #1724).
import { latin1 } from './syntax.js'

/** Compresses bytes with zlib/deflate (RFC 1950). Used for `/FlateDecode` streams. */
export type Compressor = (data: Uint8Array) => Uint8Array

/** Writes indirect objects in any order and assembles a complete PDF file. */
export class PdfWriter {
  private readonly chunks: Uint8Array[] = []
  private readonly offsets: number[] = []
  private size = 0
  private next = 1
  private readonly compress: Compressor | undefined

  constructor(header: string, compress?: Compressor) {
    this.compress = compress
    // The binary comment marks the file as binary for transfer tools (ISO 32000-1 §7.5.2).
    this.raw(`%PDF-${header}\n%\xE2\xE3\xCF\xD3\n`)
  }

  /** Reserves an object number. */
  alloc(): number {
    return this.next++
  }

  /** Writes `n 0 obj <body> endobj`. */
  object(n: number, body: string): void {
    this.offsets[n] = this.size
    this.raw(`${n} 0 obj\n${body}\nendobj\n`)
  }

  /**
   * Writes a stream object. `dict` holds extra dictionary entries (without `<< >>` and `/Length`).
   * When `filtered` is false and a compressor is configured, the data is compressed with FlateDecode.
   */
  stream(n: number, dict: string, data: Uint8Array, filtered = false): void {
    let bytes = data
    let entries = dict
    if (!filtered && this.compress) {
      bytes = this.compress(bytes)
      entries += '/Filter/FlateDecode'
    }
    this.offsets[n] = this.size
    this.raw(`${n} 0 obj\n<<${entries}/Length ${bytes.length}>>\nstream\n`)
    this.push(bytes)
    this.raw('\nendstream\nendobj\n')
  }

  /** Writes the xref table and trailer; returns the file as byte chunks. */
  finish(root: number, info: number, extraTrailer: string): Uint8Array[] {
    const count = this.next
    const xrefAt = this.size
    let xref = `xref\n0 ${count}\n0000000000 65535 f \n`
    for (let i = 1; i < count; i++) {
      const off = this.offsets[i]
      xref += off === undefined ? '0000000000 65535 f \n' : `${String(off).padStart(10, '0')} 00000 n \n`
    }
    this.raw(xref)
    this.raw(`trailer\n<</Size ${count}/Root ${root} 0 R/Info ${info} 0 R${extraTrailer}>>\nstartxref\n${xrefAt}\n%%EOF\n`)
    return this.chunks
  }

  private raw(s: string): void {
    this.push(latin1(s))
  }

  private push(bytes: Uint8Array): void {
    this.chunks.push(bytes)
    this.size += bytes.length
  }
}

/** Joins byte chunks into one array. */
export function concat(chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0
  for (const c of chunks) total += c.length
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}
