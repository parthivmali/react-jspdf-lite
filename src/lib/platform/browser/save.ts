import type { PdfDocument } from '../../core/document.js'
import { PdfError } from '../../errors.js'
import { toBlob } from '../../output/build.js'

function requireDom(what: string): Document {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new PdfError('E_PLATFORM', `${what} needs a browser document. In Node use saveToFile from jspdf-lite/node.`)
  }
  return document
}

/**
 * Downloads the PDF in the browser (via a temporary `<a download>` link).
 * @param filename default `'document.pdf'`.
 */
export function save(doc: PdfDocument, filename = 'document.pdf'): void {
  const d = requireDom('save()')
  const url = URL.createObjectURL(toBlob(doc))
  const a = d.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  a.style.display = 'none'
  d.body.appendChild(a)
  a.click()
  a.remove()
  // Revoke later: some browsers read the URL after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/**
 * Returns a `blob:` URL for the PDF (e.g. for an `<iframe>` or `window.open`).
 * Call `URL.revokeObjectURL(url)` when it is no longer needed.
 */
export function toObjectUrl(doc: PdfDocument): string {
  requireDom('toObjectUrl()')
  return URL.createObjectURL(toBlob(doc))
}

/**
 * Opens the PDF in a new browser tab. Unlike jsPDF's `output('dataurlnewwindow')`, no HTML is
 * written into the new window (jsPDF GHSA-wfv2). Returns the new window, or `null` if a popup
 * blocker stopped it.
 */
export function openInNewWindow(doc: PdfDocument): Window | null {
  const url = toObjectUrl(doc)
  // Not the 'noopener' feature: with it window.open always returns null (HTML spec), so callers could
  // not detect a blocked popup. Clearing `opener` gives the same isolation from this page.
  const win = window.open(url, '_blank')
  if (win) win.opener = null
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return win
}
