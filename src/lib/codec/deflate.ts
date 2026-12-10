// zlib (RFC 1950) / DEFLATE (RFC 1951) compressor, written from the RFCs.
// LZ77 with hash chains; each block is emitted as stored, fixed-Huffman or dynamic-Huffman,
// whichever is smallest. Synchronous so PDF output can stay synchronous like jsPDF's.

const WSIZE = 32768
const MAX_MATCH = 258
const BLOCK_TOKENS = 1 << 15

interface Tables {
  lenCode: Uint8Array // match length (3..258) → code index 0..28
  lenBase: Uint16Array
  lenExtra: Uint8Array
  distBase: Uint16Array
  distExtra: Uint8Array
  fixedLit: Uint8Array
  fixedDist: Uint8Array
}
let tables: Tables | undefined

function getTables(): Tables {
  if (tables) return tables
  const lenBase = new Uint16Array(29)
  const lenExtra = new Uint8Array(29)
  for (let i = 0, base = 3; i < 28; i++) {
    lenExtra[i] = i < 8 ? 0 : (i >> 2) - 1
    lenBase[i] = base
    base += 1 << (lenExtra[i] as number)
  }
  lenBase[28] = 258
  const lenCode = new Uint8Array(259)
  for (let i = 0; i < 28; i++) {
    for (let l = lenBase[i] as number; l < (lenBase[i] as number) + (1 << (lenExtra[i] as number)); l++) lenCode[l] = i
  }
  lenCode[258] = 28
  const distBase = new Uint16Array(30)
  const distExtra = new Uint8Array(30)
  for (let i = 0, base = 1; i < 30; i++) {
    distExtra[i] = i < 4 ? 0 : (i >> 1) - 1
    distBase[i] = base
    base += 1 << (distExtra[i] as number)
  }
  const fixedLit = new Uint8Array(288)
  fixedLit.fill(8, 0, 144).fill(9, 144, 256).fill(7, 256, 280).fill(8, 280, 288)
  const fixedDist = new Uint8Array(30).fill(5)
  tables = { lenCode, lenBase, lenExtra, distBase, distExtra, fixedLit, fixedDist }
  return tables
}

function distCode(d: number, t: Tables): number {
  // Binary search over the 30 distance bases.
  let lo = 0
  let hi = 29
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if ((t.distBase[mid] as number) <= d) lo = mid
    else hi = mid - 1
  }
  return lo
}

class BitWriter {
  buf: Uint8Array
  pos = 0
  private acc = 0
  private n = 0

  constructor(size: number) {
    this.buf = new Uint8Array(size)
  }

  bits(value: number, len: number): void {
    this.acc |= value << this.n
    this.n += len
    while (this.n >= 8) {
      this.byte(this.acc & 255)
      this.acc >>>= 8
      this.n -= 8
    }
  }

  align(): void {
    if (this.n > 0) this.byte(this.acc & 255)
    this.acc = 0
    this.n = 0
  }

  byte(b: number): void {
    if (this.pos === this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2)
      next.set(this.buf)
      this.buf = next
    }
    this.buf[this.pos++] = b
  }
}

/** Huffman code lengths limited to `limit` bits. Always yields a complete code over ≥ 2 symbols. */
function codeLengths(freq: Uint32Array, limit: number): Uint8Array {
  const n = freq.length
  const lens = new Uint8Array(n)
  const w = Float64Array.from(freq)
  for (;;) {
    const syms: number[] = []
    for (let i = 0; i < n; i++) if ((w[i] as number) > 0) syms.push(i)
    if (syms.length < 2) {
      const a = syms[0] ?? 0
      lens[a] = 1
      lens[a === 0 ? 1 : 0] = 1
      return lens
    }
    syms.sort((a, b) => (w[a] as number) - (w[b] as number) || a - b)
    // Two-queue Huffman construction.
    const m = syms.length
    const weight = new Float64Array(2 * m - 1)
    const parent = new Int32Array(2 * m - 1)
    for (let i = 0; i < m; i++) weight[i] = w[syms[i] as number] as number
    let leaf = 0
    let node = m
    let next = m
    const pick = (): number => {
      if (leaf < m && (node >= next || (weight[leaf] as number) <= (weight[node] as number))) return leaf++
      return node++
    }
    for (; next < 2 * m - 1; next++) {
      const a = pick()
      const b = pick()
      weight[next] = (weight[a] as number) + (weight[b] as number)
      parent[a] = next
      parent[b] = next
    }
    const depth = new Uint8Array(2 * m - 1)
    let max = 0
    for (let i = 2 * m - 3; i >= 0; i--) {
      depth[i] = (depth[parent[i] as number] as number) + 1
      if (i < m && (depth[i] as number) > max) max = depth[i] as number
    }
    if (max <= limit) {
      for (let i = 0; i < m; i++) lens[syms[i] as number] = depth[i] as number
      return lens
    }
    // Too deep: flatten the frequency distribution and retry.
    for (let i = 0; i < n; i++) if ((w[i] as number) > 0) w[i] = Math.ceil((w[i] as number) / 2)
  }
}

/** Canonical Huffman codes, bit-reversed for LSB-first output. */
function canonical(lens: Uint8Array): Uint16Array {
  const count = new Uint16Array(16)
  for (const l of lens) count[l] = (count[l] as number) + 1
  count[0] = 0
  const next = new Uint16Array(16)
  for (let b = 1, code = 0; b < 16; b++) {
    code = (code + (count[b - 1] as number)) << 1
    next[b] = code
  }
  const codes = new Uint16Array(lens.length)
  for (let s = 0; s < lens.length; s++) {
    const l = lens[s] as number
    if (l === 0) continue
    let c = next[l] as number
    next[l] = c + 1
    let r = 0
    for (let i = 0; i < l; i++) { r = (r << 1) | (c & 1); c >>= 1 }
    codes[s] = r
  }
  return codes
}

const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]

function writeBlock(out: BitWriter, data: Uint8Array, start: number, end: number, tokens: Uint32Array, count: number, final: boolean): void {
  const t = getTables()
  const litFreq = new Uint32Array(286)
  const distFreq = new Uint32Array(30)
  let extraBits = 0
  for (let i = 0; i < count; i++) {
    const tok = tokens[i] as number
    if (tok < 256) { litFreq[tok] = (litFreq[tok] as number) + 1; continue }
    const lc = t.lenCode[tok >>> 16] as number
    const dc = distCode((tok & 0xffff) + 1, t)
    litFreq[257 + lc] = (litFreq[257 + lc] as number) + 1
    distFreq[dc] = (distFreq[dc] as number) + 1
    extraBits += (t.lenExtra[lc] as number) + (t.distExtra[dc] as number)
  }
  litFreq[256] = 1

  const litLens = codeLengths(litFreq, 15)
  const distLens = codeLengths(distFreq, 15)
  let hlit = 286
  while (hlit > 257 && litLens[hlit - 1] === 0) hlit--
  let hdist = 30
  while (hdist > 1 && distLens[hdist - 1] === 0) hdist--

  // Run-length encode the code lengths (symbols 16/17/18).
  const all = new Uint8Array(hlit + hdist)
  all.set(litLens.subarray(0, hlit))
  all.set(distLens.subarray(0, hdist), hlit)
  const rle: number[] = []
  const clFreq = new Uint32Array(19)
  for (let i = 0; i < all.length;) {
    const v = all[i] as number
    let run = 1
    while (i + run < all.length && all[i + run] === v) run++
    let left = run
    if (v === 0) {
      while (left >= 11) { const r = Math.min(left, 138); rle.push(18, r - 11); left -= r }
      if (left >= 3) { rle.push(17, left - 3); left = 0 }
    } else {
      rle.push(v, -1)
      left--
      while (left >= 3) { const r = Math.min(left, 6); rle.push(16, r - 3); left -= r }
    }
    while (left-- > 0) rle.push(v, -1)
    i += run
  }
  for (let i = 0; i < rle.length; i += 2) clFreq[rle[i] as number] = (clFreq[rle[i] as number] as number) + 1
  const clLens = codeLengths(clFreq, 7)
  let hclen = 19
  while (hclen > 4 && clLens[CL_ORDER[hclen - 1] as number] === 0) hclen--

  const cost = (lit: Uint8Array, dist: Uint8Array): number => {
    let bits = extraBits
    for (let i = 0; i < 286; i++) bits += (litFreq[i] as number) * (lit[i] as number)
    for (let i = 0; i < 30; i++) bits += (distFreq[i] as number) * (dist[i] as number)
    return bits
  }
  let dynBits = 17 + 3 * hclen + cost(litLens, distLens)
  for (let i = 0; i < rle.length; i += 2) {
    const s = rle[i] as number
    dynBits += (clLens[s] as number) + (s === 16 ? 2 : s === 17 ? 3 : s === 18 ? 7 : 0)
  }
  const fixedBits = 3 + cost(t.fixedLit, t.fixedDist)
  const storedBits = (end - start) * 8 + 40 * Math.max(1, Math.ceil((end - start) / 65535))

  if (storedBits <= dynBits && storedBits <= fixedBits) {
    let at = start
    do {
      const len = Math.min(65535, end - at)
      const last = final && at + len === end
      out.bits(last ? 1 : 0, 3)
      out.align()
      out.byte(len & 255); out.byte(len >> 8); out.byte(~len & 255); out.byte((~len >> 8) & 255)
      for (let i = 0; i < len; i++) out.byte(data[at + i] as number)
      at += len
    } while (at < end)
    return
  }

  let lit: Uint8Array
  let dist: Uint8Array
  const fixed = fixedBits <= dynBits
  out.bits(final ? 1 : 0, 1)
  if (fixed) {
    out.bits(1, 2) // BTYPE 01: fixed Huffman codes
    lit = t.fixedLit
    dist = t.fixedDist
  } else {
    out.bits(2, 2) // BTYPE 10: dynamic Huffman codes
    out.bits(hlit - 257, 5)
    out.bits(hdist - 1, 5)
    out.bits(hclen - 4, 4)
    for (let i = 0; i < hclen; i++) out.bits(clLens[CL_ORDER[i] as number] as number, 3)
    const clCodes = canonical(clLens)
    for (let i = 0; i < rle.length; i += 2) {
      const s = rle[i] as number
      out.bits(clCodes[s] as number, clLens[s] as number)
      if (s >= 16) out.bits(rle[i + 1] as number, s === 16 ? 2 : s === 17 ? 3 : 7)
    }
    lit = litLens
    dist = distLens
  }
  const litCodes = canonical(lit)
  const distCodes = canonical(dist)
  for (let i = 0; i < count; i++) {
    const tok = tokens[i] as number
    if (tok < 256) { out.bits(litCodes[tok] as number, lit[tok] as number); continue }
    const len = tok >>> 16
    const d = (tok & 0xffff) + 1
    const lc = t.lenCode[len] as number
    out.bits(litCodes[257 + lc] as number, lit[257 + lc] as number)
    const le = t.lenExtra[lc] as number
    if (le) out.bits(len - (t.lenBase[lc] as number), le)
    const dc = distCode(d, t)
    out.bits(distCodes[dc] as number, dist[dc] as number)
    const de = t.distExtra[dc] as number
    if (de) out.bits(d - (t.distBase[dc] as number), de)
  }
  out.bits(litCodes[256] as number, lit[256] as number)
}

/** Adler-32 checksum (RFC 1950). */
export function adler32(data: Uint8Array): number {
  let a = 1
  let b = 0
  for (let i = 0; i < data.length;) {
    const end = Math.min(i + 5552, data.length)
    for (; i < end; i++) { a += data[i] as number; b += a }
    a %= 65521
    b %= 65521
  }
  return ((b << 16) | a) >>> 0
}

/** Options for {@link deflate}. */
export interface DeflateOptions {
  /** Match search effort, 1 (fastest) – 9 (smallest). Default 6. */
  level?: number
}

/**
 * Compresses bytes into the zlib format (RFC 1950), as used by PDF `/FlateDecode` streams.
 * Pass it as `createPdf({ compress: deflate })`.
 */
export function deflate(data: Uint8Array, options: DeflateOptions = {}): Uint8Array {
  const level = Math.max(1, Math.min(9, Math.round(options.level ?? 6)))
  const maxChain = [4, 8, 16, 32, 64, 128, 256, 1024, 4096][level - 1] as number
  const n = data.length
  const out = new BitWriter(Math.max(1024, (n >> 1) + 64))
  out.byte(0x78)
  out.byte(0x9c)

  // Tables are sized to the input: PDF content streams are usually a few KB, and fixed 32K-entry
  // tables (~384 KB per call) made large documents churn through hundreds of MB of garbage.
  const bits = Math.min(15, Math.max(8, 32 - Math.clz32(n)))
  const hashMask = (1 << bits) - 1
  const wmask = (n >= WSIZE ? WSIZE : 1 << bits) - 1
  const head = new Int32Array(hashMask + 1).fill(-1)
  const prev = new Int32Array(wmask + 1).fill(-1)
  const tokens = new Uint32Array(Math.min(BLOCK_TOKENS, n + 1))
  let count = 0
  let blockStart = 0
  const hash = (i: number): number => (((data[i] as number) << 10) ^ ((data[i + 1] as number) << 5) ^ (data[i + 2] as number)) & hashMask
  const insert = (i: number): void => {
    const h = hash(i)
    prev[i & wmask] = head[h] as number
    head[h] = i
  }

  let i = 0
  while (i < n) {
    let best = 0
    let bestDist = 0
    if (i + 2 < n) {
      const h = hash(i)
      let cand = head[h] as number
      const max = Math.min(MAX_MATCH, n - i)
      let chain = maxChain
      while (cand >= 0 && i - cand <= WSIZE && chain-- > 0) {
        if (data[cand + best] === data[i + best] || best === 0) {
          let l = 0
          while (l < max && data[cand + l] === data[i + l]) l++
          if (l > best) {
            best = l
            bestDist = i - cand
            if (l === max) break
          }
        }
        // Chain entries inside the window are never overwritten (a slot is reused only WSIZE
        // positions later), so the chain strictly decreases; `chain` bounds the walk regardless.
        cand = prev[cand & wmask] as number
      }
      prev[i & wmask] = head[h] as number
      head[h] = i
    }
    if (best >= 3) {
      tokens[count++] = (best << 16) | (bestDist - 1)
      if (best <= 32) for (let j = 1; j < best && i + j + 2 < n; j++) insert(i + j)
      i += best
    } else {
      tokens[count++] = data[i] as number
      i++
    }
    if (count === tokens.length) {
      writeBlock(out, data, blockStart, i, tokens, count, false)
      blockStart = i
      count = 0
    }
  }
  writeBlock(out, data, blockStart, n, tokens, count, true)
  out.align()
  const sum = adler32(data)
  out.byte(sum >>> 24)
  out.byte((sum >>> 16) & 255)
  out.byte((sum >>> 8) & 255)
  out.byte(sum & 255)
  return out.buf.slice(0, out.pos)
}
