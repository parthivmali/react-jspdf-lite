// The output-hook and resource registry that feature modules (images, links, forms, encryption…)
// build on. Tested directly so M2+ modules start from a verified contract.
import { describe, expect, it } from 'vitest'
import { circle, createPdf, lines, rect, roundedRect, toBytes } from 'jspdf-lite'
import { emit, useHook, useResource } from '../src/lib/core/document.js'
import { checkStructure, contentStreams, FIXED, readWithPdfJs } from './helpers/pdf.js'

describe('extension points', () => {
  it('lets a hook add catalog, page and trailer entries and pre-filtered streams', async () => {
    const doc = createPdf(FIXED)
    let calls = 0
    useHook(doc, 'test', (ctx) => {
      calls++
      const n = ctx.w.alloc()
      ctx.w.object(n, `<</Type/Outlines/Count 0>>`)
      ctx.catalog.push(`/Outlines ${n} 0 R`)
      ctx.pageEntries[0]?.push('/Rotate 90')
      ctx.trailer.push('/X 1')
      const s = ctx.w.alloc()
      // A stream that is already filtered must not be compressed again.
      ctx.w.stream(s, '/Filter/ASCIIHexDecode', ctx.bytes(s, new TextEncoder().encode('48656C6C6F>')), true)
      expect(ctx.str(n, 'é')).toBe('<FEFF00E9>')
      // Allocated but never written: becomes a free xref entry.
      ctx.w.alloc()
    })
    useHook(doc, 'test', () => { calls += 100 }) // same key: ignored
    const bytes = toBytes(doc)
    expect(calls).toBe(1)
    const s = Buffer.from(bytes).toString('latin1')
    expect(s).toMatch(/\/Type\/Catalog\/Pages 2 0 R\/Outlines \d+ 0 R>>/)
    expect(s).toContain('0 R/Rotate 90>>')
    expect(s).toContain('/X 1>>')
    expect(s).toContain('<</Filter/ASCIIHexDecode/Length 11>>')
    expect(s.match(/0000000000 65535 f \n/g)).toHaveLength(2) // object 0 + the unwritten one
    checkStructure(bytes)
    const r = await readWithPdfJs(bytes)
    expect(r.pages[0]?.width).toBeCloseTo(841.89, 2) // rotated by the hook
  })

  it('registers each resource once and lists it in the shared resource dictionary', () => {
    const doc = createPdf(FIXED)
    let created = 0
    const make = (): void => {
      useResource(doc, 'gs:half', (i) => {
        created++
        return { category: 'ExtGState', name: `GS${i}`, write: (ctx) => { const n = ctx.w.alloc(); ctx.w.object(n, '<</ca 0.5>>'); return n } }
      })
    }
    make()
    make()
    emit(doc, '/GS1 gs')
    const s = Buffer.from(toBytes(doc)).toString('latin1')
    expect(created).toBe(1)
    expect(s).toMatch(/\/ExtGState<<\/GS1 \d+ 0 R>>/)
    expect(contentStreams(toBytes(doc))[0]).toContain('/GS1 gs')
  })
})

describe('shape edge cases', () => {
  it('handles negative sizes, default styles and open line sets', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    roundedRect(doc, 100, 100, -40, -20, 5, 5, 'D')
    roundedRect(doc, 100, 100, 0, 0, 5, 5)
    rect(doc, 0, 0, 1, 1, undefined)
    circle(doc, 10, 10, 5)
    lines(doc, [[5, 5]], 0, 0)
    const c = contentStreams(toBytes(doc))[0] ?? ''
    // Negative width/height: corners go the other way but stay inside the box.
    expect(c).toContain('95 741.89 m 65 741.89 l')
    expect(c).toContain('0 841.89 m 5 836.89 l S')
    expect(c).not.toContain('NaN')
  })
})
