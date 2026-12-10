// Standards check (ISO 32000-1): every golden PDF must pass `qpdf --check`, an independent validator
// of file structure, cross-reference data and stream decoding. Runs where qpdf is installed (the Linux
// CI job installs it); elsewhere it is skipped with this visible reason.
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = path.resolve(import.meta.dirname, 'golden')
const hasQpdf = spawnSync('qpdf', ['--version']).status === 0

describe.skipIf(!hasQpdf)('qpdf --check on golden PDFs (skipped: qpdf is not installed here)', () => {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.pdf'))) {
    it(`${file} has no structural, xref or stream errors`, () => {
      const r = spawnSync('qpdf', ['--check', path.join(dir, file)], { encoding: 'utf8' })
      expect(r.stdout + r.stderr).toContain('No syntax or stream encoding errors found')
      expect(r.status).toBe(0)
    })
  }
})
