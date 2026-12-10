// Lists every coverage exclusion in src/lib (§14.1). Each must be written as
// `/* v8 ignore next -- <reason> */` (or start/stop) and carry a reason; the total goes into STATUS.md.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
const found = []
const bad = []
for (const file of walk(path.join(root, 'src', 'lib')).filter((f) => f.endsWith('.ts'))) {
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    const where = `${path.relative(root, file).replaceAll('\\', '/')}:${i + 1}`
    // Mutation-testing exclusions (equivalent mutants): `// Stryker disable next-line <mutator>: <reason>`
    const s = /Stryker\s+disable\b[^:]*(?::\s*(.+))?$/.exec(line)
    if (s) {
      if (!s[1]) bad.push(where)
      found.push(`${where}  [mutation] ${s[1] ?? '(no reason)'}`)
      return
    }
    const m = /(?:v8|c8|istanbul)\s+ignore\b(.*)$/.exec(line)
    if (!m) return
    const reason = /--\s*(.+?)\s*\*\//.exec(m[1])?.[1]
    if (!reason) bad.push(where)
    found.push(`${where}  ${reason ?? '(no reason)'}`)
  })
}
console.log(`coverage-ignores: ${found.length} exclusion(s)`)
for (const f of found) console.log(`  ${f}`)
if (bad.length) {
  console.error(`coverage-ignores: ${bad.length} exclusion(s) without a "-- reason"`)
  process.exit(1)
}
