// Web Worker smoke test: a module worker imports jspdf-lite, builds PDFs and transfers the bytes.
import { describe, expect, it } from 'vitest'
import { inBrowser, sha256Hex, validate } from './helpers.js'
import { PARITY_SHA256 } from './sample.js'
import type { WorkerRequest, WorkerResponse } from './pdf.worker.js'

function runWorker(request: WorkerRequest): Promise<WorkerResponse> {
  // Vite bundles `new Worker(new URL(..., import.meta.url), { type: 'module' })` as a module worker.
  const worker = new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<WorkerResponse>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('worker timed out')), 20_000)
    const done = (): void => { clearTimeout(timer); worker.terminate() }
    worker.addEventListener('message', (e: MessageEvent<WorkerResponse>) => { done(); resolve(e.data) })
    worker.addEventListener('error', (e) => { done(); reject(new Error(`worker error: ${e.message}`)) })
    worker.addEventListener('messageerror', () => { done(); reject(new Error('worker messageerror')) })
    worker.postMessage(request)
  })
}

describe.skipIf(!inBrowser)('Web Worker', () => {
  it('builds a PDF in a module worker and transfers valid bytes back', async () => {
    const lines = ['Made in a worker', 'Prix : 12 € – très bien', 'Grüße']
    const res = await runWorker({ lines })
    expect(res.hasDocument).toBe(false)
    expect(res.bytes).toBeInstanceOf(Uint8Array)
    expect(res.blobSize).toBe(res.bytes.length)
    const r = await validate(res.bytes)
    expect(r.pages).toHaveLength(1)
    expect(r.pages[0]?.text).toBe(lines.join(''))
  })

  it('refuses DOM-only helpers in a worker with E_PLATFORM', async () => {
    const res = await runWorker({ lines: ['x'] })
    expect(res.saveError).toBe('E_PLATFORM')
  })

  it('produces the same bytes as Node and the main thread for the parity sample', async () => {
    const res = await runWorker({ lines: [] })
    expect(await sha256Hex(res.parity)).toBe(PARITY_SHA256)
  })
})
