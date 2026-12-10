// File output for the compat class's save(): a browser download when a DOM exists, otherwise a file
// write in Node, Deno or Bun. The Node path cannot use a static `node:` import (platform/node does),
// because the compat entry must bundle for browsers; it looks `fs` up at call time instead with
// `process.getBuiltinModule` (Node ≥ 20.16, Deno 2, Bun). Nothing runs at import time.
import type { PdfDocument } from '../core/document.js'
import { PdfError } from '../errors.js'
import { buildChunks, toBytes } from '../output/build.js'
import { save as browserSave } from '../platform/browser/save.js'

/** The part of `node:fs` that save() uses. */
export interface NodeFs {
  writeFileSync(path: string, data: Uint8Array): void
  readonly promises: { writeFile(path: string, data: Iterable<Uint8Array>): Promise<void> }
}

/** Finds `node:fs` through `process.getBuiltinModule`, or returns `undefined` (browsers, workers). */
export function nodeFs(g: unknown = globalThis): NodeFs | undefined {
  const p = (g as { process?: { getBuiltinModule?: (id: string) => unknown } }).process
  return typeof p?.getBuiltinModule === 'function' ? (p.getBuiltinModule('node:fs') as NodeFs | undefined) : undefined
}

/**
 * Saves the document like jsPDF's `save()`: downloads it in a browser, writes `filename` in Node.
 * With `returnPromise` the result is a promise (the Node write is then asynchronous).
 */
export function saveDocument(doc: PdfDocument, filename: string, returnPromise: boolean, fs: NodeFs | undefined = nodeFs()): Promise<void> | undefined {
  if (typeof document !== 'undefined') {
    browserSave(doc, filename)
    return returnPromise ? Promise.resolve() : undefined
  }
  if (!fs) throw new PdfError('E_PLATFORM', 'save() needs a browser document or a runtime with process.getBuiltinModule (Node ≥ 20.16, Deno, Bun). Use output("arraybuffer") and write the bytes yourself.')
  // The asynchronous write streams the chunks, so the whole file is never joined into one buffer.
  if (returnPromise) return fs.promises.writeFile(filename, buildChunks(doc))
  fs.writeFileSync(filename, toBytes(doc))
  return undefined
}
