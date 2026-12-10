// Behaviour that the feature-focused test files do not reach: browser helpers (with a minimal DOM
// stub; real browsers run in the browser suite), every paint style, custom-font lookup, defaults.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPdf, rect, setFont, getFont, getFontList, putTotalPages, text, toBytes, PdfError, type FontFace } from 'jspdf-lite'
import { useResource } from '../src/lib/core/document.js'
import { openInNewWindow, save, toObjectUrl } from 'jspdf-lite/browser'
import { colorOp } from '../src/lib/core/color.js'
import { pageSize } from '../src/lib/core/units.js'
import { contentStreams, FIXED } from './helpers/pdf.js'

describe('browser helpers (DOM stub)', () => {
  const g = globalThis as Record<string, unknown>
  afterEach(() => {
    delete g['document']
    delete g['window']
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function stubDom(): { anchor: Record<string, unknown>; clicked: () => number } {
    let clicks = 0
    const anchor: Record<string, unknown> = { style: {}, click: () => { clicks++ }, remove: vi.fn() }
    g['document'] = { createElement: vi.fn(() => anchor), body: { appendChild: vi.fn() } }
    return { anchor, clicked: () => clicks }
  }

  it('save() downloads through a temporary link and revokes the URL later', async () => {
    vi.useFakeTimers()
    const { anchor, clicked } = stubDom()
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/1')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const doc = createPdf(FIXED)
    save(doc, 'report.pdf')
    expect(clicked()).toBe(1)
    expect(anchor['download']).toBe('report.pdf')
    expect(anchor['href']).toBe('blob:test/1')
    expect(anchor['remove']).toHaveBeenCalled()
    expect(anchor['rel']).toBe('noopener')
    expect((anchor['style'] as Record<string, string>)['display']).toBe('none')
    const d = g['document'] as { createElement: ReturnType<typeof vi.fn>; body: { appendChild: ReturnType<typeof vi.fn> } }
    expect(d.createElement).toHaveBeenCalledWith('a')
    expect(d.body.appendChild).toHaveBeenCalledWith(anchor)
    const blob = create.mock.calls[0]?.[0] as Blob
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(toBytes(doc))
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(30_000)
    expect(revoke).toHaveBeenCalledWith('blob:test/1')
    save(doc)
    expect(anchor['download']).toBe('document.pdf')
  })

  it('RT-SEC-OUTPUT-HTML [GHSA-wfv2-pwc8-crg5] toObjectUrl() and openInNewWindow() use blob: URLs, never document.write', () => {
    vi.useFakeTimers()
    stubDom()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/2')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    // An opened popup is returned with its opener cut (same isolation as 'noopener', which would make
    // window.open always return null); a blocked popup returns null.
    const popup = { opener: {} as unknown }
    const open = vi.fn<(url: string, target: string) => typeof popup | null>(() => popup)
    g['window'] = { open }
    const doc = createPdf(FIXED)
    expect(toObjectUrl(doc)).toBe('blob:test/2')
    expect(openInNewWindow(doc)).toBe(popup)
    expect(popup.opener).toBeNull()
    expect(open).toHaveBeenCalledWith('blob:test/2', '_blank')
    open.mockReturnValueOnce(null)
    expect(openInNewWindow(doc)).toBeNull()
    vi.advanceTimersByTime(60_000)
    expect(revoke).toHaveBeenCalledWith('blob:test/2')
  })

  it('throws E_PLATFORM when the document exists but object URLs do not', () => {
    stubDom()
    vi.spyOn(URL, 'createObjectURL').mockImplementation(undefined as never)
    const desc = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
    Object.defineProperty(URL, 'createObjectURL', { value: undefined, configurable: true })
    try {
      expect(() => save(createPdf())).toThrowError(expect.objectContaining({ code: 'E_PLATFORM' }))
    } finally {
      if (desc) Object.defineProperty(URL, 'createObjectURL', desc)
    }
  })

  it('throws E_PLATFORM outside a browser', () => {
    const doc = createPdf()
    expect(() => save(doc)).toThrowError(expect.objectContaining({ code: 'E_PLATFORM' }))
    expect(() => toObjectUrl(doc)).toThrowError(PdfError)
  })
})

describe('paint styles', () => {
  it('maps every jsPDF style alias to its PDF operator', () => {
    const doc = createPdf({ ...FIXED, unit: 'pt' })
    const styles = ['S', 'D', 'F', 'f', 'FD', 'DF', 'B', 'F*', 'f*', 'B*', 'FD*', 'DF*', 'n'] as const
    for (const s of styles) rect(doc, 0, 0, 1, 1, s)
    const ops = (contentStreams(toBytes(doc))[0] ?? '').split('\n').filter((l) => l.includes(' re ')).map((l) => l.split(' ').pop())
    expect(ops).toEqual(['S', 'S', 'f', 'f', 'B', 'B', 'B', 'f*', 'f*', 'B*', 'B*', 'B*', 'n'])
  })
})

describe('defaults and small branches', () => {
  it('ignores warnings when no onWarning handler is given', () => {
    const doc = createPdf(FIXED)
    expect(() => text(doc, '漢', 10, 10)).not.toThrow()
  })

  it('rejects an empty total-pages alias', () => {
    expect(() => putTotalPages(createPdf(), '')).toThrowError(expect.objectContaining({ code: 'E_ARGUMENT' }))
  })

  it('combines a bold weight with an already bold-italic style', () => {
    const doc = createPdf()
    setFont(doc, 'times', 'bolditalic', 700)
    expect(getFont(doc).id).toBe('Times-BoldItalic')
  })

  it('numbers fonts F1, F2… even when other resource types are registered', () => {
    const doc = createPdf(FIXED)
    useResource(doc, 'gs:x', () => ({ category: 'ExtGState', name: 'GS1', write: (ctx) => { const n = ctx.w.alloc(); ctx.w.object(n, '<<>>'); return n } }))
    text(doc, 'a', 10, 10)
    setFont(doc, 'courier')
    text(doc, 'b', 10, 20)
    const s = Buffer.from(toBytes(doc)).toString('latin1')
    expect(s).toMatch(/\/Font<<\/F1 \d+ 0 R\/F2 \d+ 0 R>>/)
  })

  it('encodes gray stroke colours and keeps landscape formats landscape', () => {
    expect(colorOp([10, 10, 10], true)).toBe('0.0392 G')
    expect(pageSize([100, 50], 'landscape', 1)).toEqual([100, 50])
    expect(pageSize([50, 100], 'portrait', 1)).toEqual([50, 100])
  })

  it('resolves custom font families before standard ones, falling back to their normal style', () => {
    const doc = createPdf(FIXED)
    const face: FontFace = {
      id: 'MyFont-Regular', ascent: 800, descent: -200, capHeight: 700,
      width: (t) => t.length * 500,
      encode: (t) => `<${[...t].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}>`,
      write: (ctx) => { const n = ctx.w.alloc(); ctx.w.object(n, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'); return n },
    }
    doc._.fonts.set('myfont', new Map([['normal', face]]))
    setFont(doc, 'MyFont', 'bold')
    expect(getFont(doc).id).toBe('MyFont-Regular')
    expect(getFontList(doc)['myfont']).toEqual(['normal'])
    expect(getFontList(doc)['helvetica']).toEqual(['normal', 'bold', 'italic', 'bolditalic'])
    text(doc, 'Hi', 10, 10)
    expect(contentStreams(toBytes(doc))[0]).toContain('<00480069> Tj')
    doc._.fonts.set('emptyfamily', new Map())
    expect(() => setFont(doc, 'emptyfamily')).toThrowError(expect.objectContaining({ code: 'E_FONT' }))
  })
})
