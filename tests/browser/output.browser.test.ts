// Output formats in real browsers: toBytes, toArrayBuffer, toBlob and toDataUri must all carry the same
// bytes, and the browser's own Blob/fetch/atob must read them back unchanged.
import { describe, expect, it } from 'vitest'
import { toArrayBuffer, toBlob, toBytes, toDataUri } from 'jspdf-lite'
import { inBrowser, validate } from './helpers.js'
import { buildSample } from './sample.js'

describe.skipIf(!inBrowser)('output in the browser', () => {
  const doc = buildSample(true)
  const bytes = toBytes(doc)

  it('toBytes returns a valid PDF', async () => {
    expect(bytes).toBeInstanceOf(Uint8Array)
    const r = await validate(bytes)
    expect(r.pages).toHaveLength(2)
  })

  it('toArrayBuffer returns exactly the PDF bytes', async () => {
    const ab = toArrayBuffer(doc)
    expect(ab).toBeInstanceOf(ArrayBuffer)
    expect(ab.byteLength).toBe(bytes.length)
    expect(new Uint8Array(ab)).toEqual(bytes)
    await validate(new Uint8Array(ab))
  })

  it('toBlob returns an application/pdf Blob the browser reads back byte for byte', async () => {
    const blob = toBlob(doc)
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBe(bytes.length)
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
    // Also through the stream and Response readers.
    expect(new Uint8Array(await new Response(blob.stream()).arrayBuffer())).toEqual(bytes)
    expect(new Uint8Array(await blob.slice(0, 8).arrayBuffer())).toEqual(bytes.subarray(0, 8))
  })

  it('toDataUri returns base64 that atob and fetch both decode to the PDF bytes', async () => {
    const uri = toDataUri(doc)
    expect(uri.startsWith('data:application/pdf;base64,')).toBe(true)
    const b64 = uri.slice(uri.indexOf(',') + 1)
    expect(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))).toEqual(bytes)
    const res = await fetch(uri)
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes)
  })

  it('toDataUri with a filename keeps the data URI fetchable', async () => {
    const uri = toDataUri(doc, 'my invoice.pdf')
    expect(uri.startsWith('data:application/pdf;filename=my%20invoice.pdf;base64,')).toBe(true)
    const res = await fetch(uri)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes)
    await validate(bytes)
  })
})
