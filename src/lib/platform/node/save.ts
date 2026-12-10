/// <reference types="node" />
// Node types are referenced only here: shared library code is compiled without them.
import { writeFile } from 'node:fs/promises'
import type { PdfDocument } from '../../core/document.js'
import { buildChunks } from '../../output/build.js'

/**
 * Writes the PDF to a file (Node, Deno, Bun). The chunks are written in sequence, so the whole file
 * is never joined into a single buffer.
 *
 * @example
 * await saveToFile(doc, 'report.pdf')
 */
export async function saveToFile(doc: PdfDocument, path: string): Promise<void> {
  await writeFile(path, buildChunks(doc))
}
