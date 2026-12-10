// jspdf-lite/browser against the real DOM: blob URLs, downloads and new windows.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toBytes } from 'jspdf-lite'
import { openInNewWindow, save, toObjectUrl } from 'jspdf-lite/browser'
import { inBrowser, sha256Hex, validate } from './helpers.js'
import { buildSample } from './sample.js'

// vitest/browser throws when imported outside browser mode, so load it lazily.
const browserContext = async (): Promise<typeof import('vitest/browser')> => import('vitest/browser')

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url)
  expect(res.ok).toBe(true)
  return new Uint8Array(await res.arrayBuffer())
}

describe.skipIf(!inBrowser)('jspdf-lite/browser with the real DOM', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('toObjectUrl returns a blob: URL whose content is the PDF', async () => {
    const doc = buildSample(true)
    const url = toObjectUrl(doc)
    try {
      expect(url.startsWith('blob:')).toBe(true)
      const fetched = await fetchBytes(url)
      expect(fetched).toEqual(toBytes(doc))
      await validate(fetched)
    } finally {
      URL.revokeObjectURL(url)
    }
    await expect(fetch(url)).rejects.toThrow() // revoked URLs are gone
  })

  it('save() clicks a hidden <a download> with the filename and a blob URL of the PDF, then removes it', async () => {
    const doc = buildSample(true)
    const expected = toBytes(doc)
    const added: HTMLAnchorElement[] = []
    const observer = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n instanceof HTMLAnchorElement) added.push(n)
    })
    observer.observe(document.body, { childList: true })
    const clicked: { download: string; href: string; rel: string; hidden: boolean; connected: boolean }[] = []
    const onClick = (e: MouseEvent): void => {
      const a = e.target
      if (a instanceof HTMLAnchorElement) {
        clicked.push({ download: a.download, href: a.href, rel: a.rel, hidden: a.style.display === 'none', connected: a.isConnected })
      }
    }
    document.addEventListener('click', onClick, true)
    try {
      save(doc, 'invoice-1042.pdf')
    } finally {
      document.removeEventListener('click', onClick, true)
    }
    await Promise.resolve() // let the MutationObserver deliver
    observer.disconnect()

    expect(clicked).toHaveLength(1)
    const c = clicked[0]
    expect(c).toMatchObject({ download: 'invoice-1042.pdf', rel: 'noopener', hidden: true, connected: true })
    expect(added).toHaveLength(1)
    expect(added[0]?.isConnected).toBe(false) // removed after the click
    expect(document.querySelectorAll('a[download]')).toHaveLength(0)
    // The link's blob URL is still readable right after save() and holds the PDF.
    expect(c?.href.startsWith('blob:')).toBe(true)
    expect(await fetchBytes(c?.href ?? '')).toEqual(expected)
  })

  it('save() uses document.pdf by default', () => {
    const names: string[] = []
    const onClick = (e: MouseEvent): void => {
      if (e.target instanceof HTMLAnchorElement) {
        names.push(e.target.download)
        e.preventDefault() // no real download needed for this check
      }
    }
    document.addEventListener('click', onClick, true)
    try {
      save(buildSample(false))
    } finally {
      document.removeEventListener('click', onClick, true)
    }
    expect(names).toEqual(['document.pdf'])
  })

  it('save() starts a real browser download with the right filename and bytes (Playwright download event)', async () => {
    const { commands } = await browserContext()
    const doc = buildSample(true)
    await commands.armDownload('report.pdf')
    save(doc, 'report.pdf')
    const dl = await commands.takeDownload()
    expect(dl.filename).toBe('report.pdf')
    expect(dl.size).toBe(toBytes(doc).length)
    expect(dl.sha256).toBe(await sha256Hex(toBytes(doc)))
  })

  it('openInNewWindow does not throw and returns a Window or null (popup blockers)', () => {
    // A throw here fails the test. The popup is another realm, so check its shape, not instanceof.
    const win = openInNewWindow(buildSample(false))
    expect(win === null || typeof win.closed === 'boolean').toBe(true)
    win?.close()
  })

  it('openInNewWindow opens a blob: URL of the PDF in a new tab and cuts its opener', async () => {
    const doc = buildSample(true)
    const calls: { url: string; target: string; features: string }[] = []
    const popup = { opener: window as unknown } as Window
    vi.spyOn(window, 'open').mockImplementation((url?: string | URL, target?: string, features?: string) => {
      calls.push({ url: String(url), target: target ?? '', features: features ?? '' })
      return popup
    })
    // Returned (not null, as 'noopener' would force), with the opener cleared for isolation.
    expect(openInNewWindow(doc)).toBe(popup)
    expect(popup.opener).toBeNull()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ target: '_blank', features: '' })
    expect(calls[0]?.url.startsWith('blob:')).toBe(true)
    expect(await fetchBytes(calls[0]?.url ?? '')).toEqual(toBytes(doc))
  })
})
