// Browser entry types (needs the DOM lib). Copied as browser.ts.
import { createPdf, type PdfDocument } from 'jspdf-lite'
import { save, toObjectUrl, openInNewWindow } from 'jspdf-lite/browser'

const doc: PdfDocument = createPdf()
export const download = (): void => save(doc, 'out.pdf')
export const url: () => string = () => toObjectUrl(doc)
export const open = (): Window | null => openInNewWindow(doc)
