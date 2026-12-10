// Re-exports the public API plus the internal hook registration, for behaviour-lock tests.
export * from 'jspdf-lite'
import { useHook, type OutputHook, type PdfDocument } from '../../src/lib/core/document.js'

let n = 0
/** Registers an output hook under a unique key. */
export function useHookForTests(doc: PdfDocument, hook: OutputHook): void {
  useHook(doc, `test-${n++}`, hook)
}
