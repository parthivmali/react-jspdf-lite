'use client'
// Client component: builds a PDF in the browser with the main entry and /browser only (no /compress),
// so the client chunks must not contain the deflate module.
import { useEffect, useState } from 'react'
import { createPdf, text, toBytes, type PdfDocument } from 'jspdf-lite'
import { save, toObjectUrl } from 'jspdf-lite/browser'

function makeDoc(): PdfDocument {
  const doc = createPdf({ format: 'a4' })
  text(doc, 'Hello from a Next.js client component', 20, 25)
  return doc
}

type Result = { status: 'ok' | 'error'; message: string; pdf?: string }

export default function PdfClient() {
  const [result, setResult] = useState<Result | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const doc = makeDoc()
        const bytes = toBytes(doc)
        const url = toObjectUrl(doc)
        const viaBlob = new Uint8Array(await (await fetch(url)).arrayBuffer())
        URL.revokeObjectURL(url)
        if (viaBlob.length !== bytes.length) throw new Error('toObjectUrl bytes differ from toBytes')
        let bin = ''
        for (const b of bytes) bin += String.fromCharCode(b)
        setResult({ status: 'ok', message: `${bin.slice(0, 5)} ${bytes.length} bytes`, pdf: btoa(bin) })
      } catch (e) {
        setResult({ status: 'error', message: e instanceof Error ? (e.stack ?? e.message) : String(e) })
      }
    })()
  }, [])

  return (
    <div>
      <p id="result" data-status={result?.status} data-pdf={result?.pdf}>
        {result?.message ?? 'generating…'}
      </p>
      <button type="button" onClick={() => save(makeDoc(), 'client.pdf')}>
        Download
      </button>
    </div>
  )
}
