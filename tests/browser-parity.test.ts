// Node side of the browser parity lock: the fixed sample in tests/browser/sample.ts must hash to
// PARITY_SHA256 in Node; tests/browser/reproducibility.browser.test.ts checks the same hash in
// Chromium, Firefox and WebKit. If the output format changes on purpose, update PARITY_SHA256.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { checkStructure, readWithPdfJs } from './helpers/pdf.js'
import { PARITY_SHA256, paritySampleBytes } from './browser/sample.js'

describe('browser parity sample (Node)', () => {
  it('hashes to the SHA-256 the browser suite expects', () => {
    const bytes = paritySampleBytes()
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(PARITY_SHA256)
  })

  it('is a valid two-page PDF that pdf.js reads', async () => {
    const bytes = paritySampleBytes()
    checkStructure(bytes)
    const r = await readWithPdfJs(bytes)
    expect(r.pages.map((p) => [Math.round(p.width), Math.round(p.height)])).toEqual([[595, 842], [792, 612]])
    expect(r.pages[1]?.text).toContain('Page 2 of 2: €, é, ü, ß, “quotes”')
  })
})
