// Route handler: builds a compressed PDF on the server (Node runtime) for every request.
import { createPdf, setFont, text, toArrayBuffer } from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'

export const dynamic = 'force-dynamic'

export function GET(): Response {
  const doc = createPdf({ format: 'a4', compress: deflate })
  setFont(doc, 'helvetica', 'bold')
  text(doc, 'Hello from a Next.js route handler', 20, 25)
  // toArrayBuffer, not toBytes: toBytes is typed `Uint8Array` (= Uint8Array<ArrayBufferLike> in TS 5.7+),
  // which TypeScript does not accept as a Response body (BodyInit) without a cast.
  const body = toArrayBuffer(doc)
  return new Response(body, {
    headers: { 'content-type': 'application/pdf', 'content-length': String(body.byteLength) },
  })
}
