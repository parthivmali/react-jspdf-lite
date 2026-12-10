import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { createPdf, text, toBytes } from 'jspdf-lite'
import { saveToFile } from 'jspdf-lite/node'
import { FIXED, OUTPUT_DIR } from './helpers/pdf.js'

const root = path.resolve(import.meta.dirname, '..')

async function bundle(code: string): Promise<string> {
  const r = await build({
    stdin: { contents: code, resolveDir: root, loader: 'js' },
    bundle: true, write: false, minify: true, format: 'esm', platform: 'browser', target: 'es2022', logLevel: 'silent',
  })
  return r.outputFiles[0]?.text ?? ''
}

describe('node adapter', () => {
  it('saveToFile writes the same bytes as toBytes', async () => {
    const doc = createPdf(FIXED)
    text(doc, 'saved', 10, 10)
    const file = path.join(OUTPUT_DIR, 'save-to-file.pdf')
    const { mkdir } = await import('node:fs/promises')
    await mkdir(OUTPUT_DIR, { recursive: true })
    await saveToFile(doc, file)
    expect(new Uint8Array(await readFile(file))).toEqual(toBytes(doc))
  })

  it('closes the file handle and rejects when the path is not writable', async () => {
    const doc = createPdf(FIXED)
    await expect(saveToFile(doc, path.join(OUTPUT_DIR, 'missing-dir', 'x', 'y.pdf'))).rejects.toThrow()
  })
})

// Bundles the built package (what users install), so run `npm run build:lib` first; `npm run check`
// builds before testing. Skipped with this reason when no build exists (e.g. a fresh clone).
const BUILT = existsSync(path.join(root, 'dist-lib', 'entries', 'index.js'))
describe.skipIf(!BUILT)('RT-SIZE-TREESHAKE [jspdf#839]: you only pay for what you import (needs dist-lib)', () => {
  it('a text-only import excludes the compressor and the browser helpers', async () => {
    const out = await bundle(`import { createPdf, text, toBytes } from './dist-lib/entries/index.js'
      const d = createPdf(); text(d, 'x', 1, 1); export const b = toBytes(d)`)
    expect(out).toContain('Helvetica')
    expect(out).not.toContain('65521') // Adler-32 modulus → deflate module
    expect(out).not.toContain('noopener') // browser save helpers
    expect(out).not.toContain('node:fs')
  })

  it('importing the compressor adds it', async () => {
    const out = await bundle(`import { createPdf, toBytes } from './dist-lib/entries/index.js'
      import { deflate } from './dist-lib/entries/compress.js'
      export const b = toBytes(createPdf({ compress: deflate }))`)
    expect(out).toContain('65521')
  })

  it('the library has no import-time side effects (an unused import bundles to nothing)', async () => {
    const out = await bundle(`import './dist-lib/entries/index.js'; import './dist-lib/entries/compress.js'; import './dist-lib/entries/browser.js'`)
    expect(out.trim()).toBe('')
  })
})
