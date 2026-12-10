// Small non-cryptographic 128-bit hash: one pass over the input, two UTF-16 code units per step,
// four lanes with different seeds (murmur3-style mixing). Used for deterministic PDF file
// identifiers: the same document always gets the same /ID, different content a different one
// (PACKAGE_RECREATION.md §9.1 #11). Not for security purposes.

/** Hashes strings (UTF-16 code units) into 32 uppercase hex digits. */
export function hash128(parts: readonly string[]): string {
  let h1 = 0x9747b28c
  let h2 = 0x2c1b3c6d
  let h3 = 0x297a2d39
  let h4 = 0x85ebca6b
  const mix = (h: number, k: number): number => {
    h ^= k
    return Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64
  }
  for (const s of parts) {
    const n = s.length
    for (let i = 0; i < n; i += 2) {
      // Past the end charCodeAt gives NaN, and NaN << 16 is 0, so odd lengths need no special case.
      let k = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16)
      k = Math.imul(k, 0xcc9e2d51)
      k = Math.imul((k << 15) | (k >>> 17), 0x1b873593)
      h1 = mix(h1, k)
      h2 = mix(h2, k ^ 0x5bd1e995)
      h3 = mix(h3, (k << 7) | (k >>> 25))
      h4 = mix(h4, ~k)
    }
    // Length separator so ["ab","c"] and ["a","bc"] differ.
    h1 = mix(h1, n); h2 = mix(h2, n + 1); h3 = mix(h3, n + 2); h4 = mix(h4, n + 3)
  }
  const fin = (h: number): string => {
    h ^= h >>> 16
    h = Math.imul(h, 0x85ebca6b)
    h ^= h >>> 13
    h = Math.imul(h, 0xc2b2ae35)
    h ^= h >>> 16
    return (h >>> 0).toString(16).toUpperCase().padStart(8, '0')
  }
  // Cross-mix the lanes so each output word depends on all of them.
  h1 += h2 + h3 + h4; h2 += h1; h3 += h1; h4 += h1
  return fin(h1) + fin(h2) + fin(h3) + fin(h4)
}
