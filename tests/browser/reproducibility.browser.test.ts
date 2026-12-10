// Determinism in real browsers: the same input gives byte-identical output, and the fixed sample has
// the same SHA-256 as in Node (locked by tests/browser-parity.test.ts).
import { describe, expect, it } from 'vitest'
import { createPdf, text, toBytes, toDataUri } from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'
import { inBrowser, sha256Hex, validate } from './helpers.js'
import { buildSample, PARITY_SHA256, paritySampleBytes } from './sample.js'

describe.skipIf(!inBrowser)('reproducibility in the browser', () => {
  it('gives byte-identical output for the same input, compressed or not', () => {
    for (const compressed of [false, true]) {
      const a = toBytes(buildSample(compressed))
      const b = toBytes(buildSample(compressed))
      expect(b).toEqual(a)
      expect(toDataUri(buildSample(compressed))).toBe(toDataUri(buildSample(compressed)))
    }
  })

  it('derives the same content-hash /ID without a fixed fileId or date', () => {
    const make = (): Uint8Array => {
      const d = createPdf({ compress: deflate })
      text(d, 'no fixed id', 10, 10)
      return toBytes(d)
    }
    expect(make()).toEqual(make())
  })

  it('writing the same document twice gives the same bytes', () => {
    const doc = buildSample(true)
    expect(toBytes(doc)).toEqual(toBytes(doc))
  })

  it('matches the Node output of the parity sample byte for byte (SHA-256 via crypto.subtle)', async () => {
    const bytes = paritySampleBytes()
    expect(await sha256Hex(bytes)).toBe(PARITY_SHA256)
    await validate(bytes)
  })
})
