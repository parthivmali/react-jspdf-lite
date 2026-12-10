// RT-ZERO-DEPS: the library has no runtime dependencies and imports nothing outside itself (except
// node:* in the Node adapter). Issues caused by jsPDF's dependencies (html2canvas, canvg, dompurify,
// core-js, fflate, fast-png, @babel/runtime…) are not applicable to jspdf-lite because of this property;
// the issue ledger links them to this test.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const lib = path.resolve(import.meta.dirname, '..', 'src', 'lib')
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))

describe('RT-ZERO-DEPS: no runtime dependencies', () => {
  it('every import in src/lib is relative (node:* only in platform/node)', () => {
    const offenders: string[] = []
    for (const file of walk(lib).filter((f) => f.endsWith('.ts'))) {
      const rel = path.relative(lib, file).replaceAll('\\', '/')
      // Strip comments first: JSDoc examples such as "import { jsPDF } from 'jspdf'" are not imports.
      const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      for (const m of code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
        const spec = m[1] as string
        if (spec.startsWith('.')) continue
        if (spec.startsWith('node:') && rel.startsWith('platform/node/')) continue
        offenders.push(`${rel}: ${spec}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('the published manifest declares no dependencies of any kind', async () => {
    const src = readFileSync(path.resolve(import.meta.dirname, '..', 'scripts', 'write-lib-manifest.mjs'), 'utf8')
    expect(src).toContain('dependencies: {}')
    expect(src).not.toMatch(/peerDependencies|optionalDependencies/)
  })
})
