import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { adler32, deflate } from 'jspdf-lite/compress'
import { FULL } from './helpers/pdf.js'

// Deterministic pseudo-random bytes (xorshift32).
function random(n: number, seed = 0x12345678): Uint8Array {
  const out = new Uint8Array(n)
  let x = seed
  for (let i = 0; i < n; i++) {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5
    out[i] = x & 255
  }
  return out
}
const enc = (s: string): Uint8Array => new TextEncoder().encode(s)
const roundTrip = (d: Uint8Array, level?: number): Uint8Array => {
  const z = level === undefined ? deflate(d) : deflate(d, { level })
  const back = new Uint8Array(inflateSync(z))
  expect(back).toEqual(d)
  return z
}

describe('deflate', () => {
  it('round-trips empty and tiny inputs', () => {
    roundTrip(new Uint8Array(0))
    roundTrip(Uint8Array.of(7))
    roundTrip(Uint8Array.of(1, 2))
    roundTrip(enc('abc'))
  })

  it('compresses repetitive content (PDF operators) well', () => {
    const s = enc(Array.from({ length: 2000 }, (_, i) => `1 0 0 1 ${i % 300} 700 Tm (Row ${i}) Tj\n`).join(''))
    const z = roundTrip(s)
    expect(z.length).toBeLessThan(s.length / 5)
  })

  it('falls back to stored blocks for incompressible data', () => {
    const r = random(100_000)
    const z = roundTrip(r)
    expect(z.length).toBeLessThan(r.length + 100)
  })

  it('handles runs longer than the maximum match and the full window', () => {
    roundTrip(new Uint8Array(70_000).fill(65))
    const pattern = random(40_000, 99)
    const twice = new Uint8Array(80_000)
    twice.set(pattern)
    twice.set(pattern, 40_000)
    roundTrip(twice)
  })

  it('splits large inputs into several blocks (> 32k tokens)', () => {
    // 120 KB of mostly-literal data is > 32k tokens (several blocks); full mode uses 1 MB.
    const size = FULL ? 1_000_000 : 120_000
    const mixed = new Uint8Array(size)
    const r = random(size, 7)
    for (let i = 0; i < mixed.length; i++) mixed[i] = (r[i] as number) % 4 === 0 ? (r[i] as number) : 97 + (i % 7)
    roundTrip(mixed)
  })

  it('emits non-final Huffman blocks for skewed data with few matches (> 32k literal tokens)', () => {
    // Half the bytes come from 32 values: little to match (mostly literals) but a skewed
    // distribution, so Huffman blocks beat stored ones and the first block is not the last.
    const r = random(70_000, 11)
    const skewed = r.map((v, i) => ((r[(i * 7) % r.length] as number) < 128 ? v % 32 : v))
    const z = roundTrip(skewed)
    expect(((z[2] as number) >> 1) & 3).toBeGreaterThan(0) // first block is Huffman-coded
    expect((z[2] as number) & 1).toBe(0) // …and not final
    expect(z.length).toBeLessThan(skewed.length)
  })

  it('works at every level and clamps out-of-range levels', () => {
    const s = enc('the quick brown fox jumps over the lazy dog '.repeat(200))
    let prev = Infinity
    for (const level of [1, 3, 6, 9]) {
      const z = roundTrip(s, level)
      expect(z.length).toBeLessThanOrEqual(prev + 64)
      prev = z.length
    }
    roundTrip(s, 0)
    roundTrip(s, 42)
  })

  it('uses dynamic Huffman codes that stay within the 15-bit limit on skewed data', () => {
    // Fibonacci-like frequencies force deep Huffman trees that must be length-limited.
    const parts: number[] = []
    let a = 1
    let b = 1
    for (let sym = 0; sym < 30; sym++) {
      for (let i = 0; i < Math.min(a, 20000); i++) parts.push(sym * 7)
      ;[a, b] = [b, a + b]
    }
    // Shuffle deterministically so LZ77 cannot just match runs.
    const r = random(parts.length, 3)
    for (let i = parts.length - 1; i > 0; i--) {
      const j = (r[i] as number) * 257 % (i + 1)
      ;[parts[i], parts[j]] = [parts[j] as number, parts[i] as number]
    }
    roundTrip(Uint8Array.from(parts))
  })

  it('computes Adler-32 reference values (RFC 1950)', () => {
    expect(adler32(new Uint8Array(0))).toBe(1)
    expect(adler32(enc('Wikipedia'))).toBe(0x11e60398)
    // Long input crosses the 5552-byte modulo boundary; checked against a naive implementation.
    const r = random(20_000)
    let a = 1
    let b = 0
    for (const x of r) { a = (a + x) % 65521; b = (b + a) % 65521 }
    expect(adler32(r)).toBe(((b << 16) | a) >>> 0)
  })
})
