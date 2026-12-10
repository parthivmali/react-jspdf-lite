// Internal module test: the 128-bit hash behind deterministic file identifiers.
import { describe, expect, it } from 'vitest'
import { hash128 } from '../src/lib/codec/hash.js'

describe('hash128', () => {
  it('is stable, 32 hex digits, and sensitive to content and boundaries', () => {
    const h = hash128(['abc'])
    expect(h).toMatch(/^[0-9A-F]{32}$/)
    expect(hash128(['abc'])).toBe(h)
    expect(hash128(['abd'])).not.toBe(h)
    expect(hash128(['ab', 'c'])).not.toBe(hash128(['a', 'bc']))
    expect(hash128([])).not.toBe(hash128(['']))
  })

  it('has no collisions over 20,000 similar inputs', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 20_000; i++) seen.add(hash128([`page ${i}`]))
    expect(seen.size).toBe(20_000)
  })
})
