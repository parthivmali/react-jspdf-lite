/* global console */
// Tree-shaking probe shared by the bundler consumers: only createPdf/text/toBytes are used, so the
// bundle must not contain the deflate module (marker: its Adler-32 modulus) or the browser helpers.
// The bundle has no DOM use and is run in Node to prove it still works.
import { createPdf, text, toBytes } from 'jspdf-lite'

const doc = createPdf()
text(doc, 'tree-shaken', 10, 10)
const bytes = toBytes(doc)
console.log(`${String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4])} ${bytes.length}`)
