import { describe, expect, it } from 'vitest'
import {
  addPage, createPdf, getNumberOfPages, putTotalPages, setDocumentProperties, setFont, setLanguage, text,
  toArrayBuffer, toBlob, toBytes, toDataUri,
} from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'
import { checkStructure, contentStreams, FIXED, pdftotext, readWithPdfJs, writeOutput } from './helpers/pdf.js'

describe('output', () => {
  it('writes a structurally valid PDF that pdf.js and pdftotext read', async () => {
    const doc = createPdf(FIXED)
    text(doc, 'Hello jspdf-lite', 10, 20)
    const bytes = toBytes(doc)
    writeOutput('hello.pdf', bytes)
    expect(checkStructure(bytes).objects).toBeGreaterThanOrEqual(6)
    const r = await readWithPdfJs(bytes)
    expect(r.pages).toHaveLength(1)
    expect(r.pages[0]?.text).toBe('Hello jspdf-lite')
    expect(r.pages[0]?.width).toBeCloseTo(595.28, 2)
    expect(r.pages[0]?.height).toBeCloseTo(841.89, 2)
    const pt = pdftotext(bytes, 'hello-pdftotext.pdf')
    if (pt !== null) expect(pt).toContain('Hello jspdf-lite')
  })

  it('is byte-for-byte reproducible with a fixed date and file id', () => {
    const make = (): Uint8Array => {
      const d = createPdf(FIXED)
      text(d, 'same', 10, 10)
      return toBytes(d)
    }
    expect(make()).toEqual(make())
  })

  it('can be written repeatedly and keeps accepting content', async () => {
    const doc = createPdf(FIXED)
    text(doc, 'one', 10, 10)
    const first = toBytes(doc)
    text(doc, 'two', 10, 20)
    const second = toBytes(doc)
    expect(second.length).toBeGreaterThan(first.length)
    expect((await readWithPdfJs(second)).pages[0]?.text).toBe('onetwo')
  })

  it('compresses content streams with FlateDecode when a compressor is given', async () => {
    const plain = createPdf(FIXED)
    const packed = createPdf({ ...FIXED, compress: deflate })
    for (const d of [plain, packed]) for (let i = 0; i < 50; i++) text(d, `Line ${i} of repetitive content`, 10, 10 + i * 5)
    const a = toBytes(plain)
    const b = toBytes(packed)
    expect(b.length).toBeLessThan(a.length / 2)
    expect(Buffer.from(b).toString('latin1')).toContain('/Filter/FlateDecode')
    expect(contentStreams(b)[0]).toBe(contentStreams(a)[0])
    checkStructure(b)
    expect((await readWithPdfJs(b)).pages[0]?.text).toContain('Line 49 of repetitive content')
  })

  it('accepts a native compressor (node:zlib) through the same option', async () => {
    const { deflateSync } = await import('node:zlib')
    const doc = createPdf({ ...FIXED, compress: (d) => deflateSync(d) })
    text(doc, 'native', 10, 10)
    const r = await readWithPdfJs(toBytes(doc))
    expect(r.pages[0]?.text).toBe('native')
  })

  it('replaces the total-pages alias on every page (RT-TABLE page numbers)', async () => {
    const doc = createPdf(FIXED)
    putTotalPages(doc, '{total}')
    for (let i = 1; i <= 3; i++) {
      if (i > 1) addPage(doc)
      text(doc, `Page ${i} of {total}`, 10, 10)
    }
    expect(getNumberOfPages(doc)).toBe(3)
    const r = await readWithPdfJs(toBytes(doc))
    expect(r.pages.map((p) => p.text)).toEqual(['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3'])
  })

  it('writes document properties, including non-ASCII text, and the language', async () => {
    const doc = createPdf(FIXED)
    setDocumentProperties(doc, { title: 'Résumé – 履歴書', author: 'A. Author', subject: 's', keywords: 'k1, k2', creator: 'tests' })
    setLanguage(doc, 'en-US')
    const bytes = toBytes(doc)
    const { info } = await readWithPdfJs(bytes)
    expect(info['Title']).toBe('Résumé – 履歴書')
    expect(info['Author']).toBe('A. Author')
    expect(info['Producer']).toBe('jspdf-lite')
    expect(info['Keywords']).toBe('k1, k2')
    expect(Buffer.from(bytes).toString('latin1')).toContain('/Lang(en-US)')
    expect(Buffer.from(bytes).toString('latin1')).toContain('/CreationDate(D:20261130120000Z)')
  })

  it('produces equivalent ArrayBuffer, Blob and data URI outputs', async () => {
    const doc = createPdf(FIXED)
    setFont(doc, 'times', 'bold')
    text(doc, 'formats', 10, 10)
    const bytes = toBytes(doc)
    expect(new Uint8Array(toArrayBuffer(doc))).toEqual(bytes)
    const blob = toBlob(doc)
    expect(blob.type).toBe('application/pdf')
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
    const uri = toDataUri(doc, 'my file.pdf')
    expect(uri.startsWith('data:application/pdf;filename=my%20file.pdf;base64,')).toBe(true)
    expect(new Uint8Array(Buffer.from(uri.split(',')[1] ?? '', 'base64'))).toEqual(bytes)
    expect(toDataUri(doc).startsWith('data:application/pdf;base64,')).toBe(true)
  })

  it('base64 handles every remainder length', async () => {
    const { base64 } = await import('../src/lib/output/build.js')
    for (let n = 0; n < 8; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 97 + 13) & 255)
      expect(base64(b)).toBe(Buffer.from(b).toString('base64'))
    }
    const big = Uint8Array.from({ length: 200_001 }, (_, i) => (i * 31) & 255)
    expect(base64(big)).toBe(Buffer.from(big).toString('base64'))
  })

  it('emits only the fonts that are used', () => {
    const doc = createPdf(FIXED)
    text(doc, 'a', 10, 10)
    setFont(doc, 'courier')
    text(doc, 'b', 10, 20)
    const s = Buffer.from(toBytes(doc)).toString('latin1')
    expect(s.match(/\/Type\/Font/g)).toHaveLength(2)
    expect(s).toContain('/BaseFont/Helvetica/')
    expect(s).toContain('/BaseFont/Courier/')
    expect(s).not.toContain('Times')
  })
})
