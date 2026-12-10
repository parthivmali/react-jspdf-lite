// A CommonJS TypeScript file importing the ESM-only package: with `module: nodenext` (TS 5.8+) this
// compiles to require(), which Node 20.19+/22.12+ loads via require(esm). Copied as usage-cjs.cts.
import { createPdf, text, toBytes } from 'jspdf-lite'

const doc = createPdf()
text(doc, 'Hello from a .cts consumer', 10, 10)
export const bytes: Uint8Array = toBytes(doc)
