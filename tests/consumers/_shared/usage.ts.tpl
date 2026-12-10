// Type-level use of the public API, compiled by the ts-* consumers (strict, skipLibCheck: false). It
// avoids /browser, whose types need the DOM lib (ts-node16/nodenext are Node projects: @types/node, no DOM);
// ts-bundler checks /browser in browser.ts.
// The .tpl suffix keeps the repo's own tsc/eslint from compiling it; it is copied as usage.ts.
import { createPdf, text, rect, toBytes, PdfError, type PdfDocument, type TextOptions } from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'
import { saveToFile } from 'jspdf-lite/node'

const doc: PdfDocument = createPdf({ format: 'a4', compress: deflate })
const opts: TextOptions = { align: 'center' }
text(doc, 'Hello from a TypeScript consumer', 105, 20, opts)
rect(doc, 10, 10, 50, 20, 'S')

export const bytes: Uint8Array = toBytes(doc)
export const err: PdfError | undefined = undefined

export async function writeTo(file: string): Promise<void> {
  await saveToFile(doc, file)
}
