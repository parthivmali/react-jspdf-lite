// Validates what `npm pack` would publish from dist-lib/ (PACKAGE_RECREATION.md §15.3).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const dist = path.join(root, 'dist-lib')
const BUDGET = { unpackedBytes: 400 * 1024, files: 120, readmeBytes: 60 * 1024 }

const raw = execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: dist, encoding: 'utf8', shell: true })
const [info] = JSON.parse(raw)
const files = info.files.map((f) => ({ path: f.path.replaceAll('\\', '/'), size: f.size }))
const errors = []

const forbidden = [
  [/(^|\/)(tests?|__tests__|fixtures|examples?|scripts|docs|\.github|coverage|src)\//, 'non-library folder'],
  [/\.(test|spec)\.[cm]?[jt]s$/, 'test file'],
  [/\.map$/, 'source map (decision: not shipped)'],
  [/(^|\/)\.env/, 'environment file'],
  [/\.(tgz|zip|pdf|png|jpe?g|gif|bmp|webp|ttf|otf|xlsx|csv)$/, 'binary/sample file'],
  [/\.ts$/, 'TypeScript source'],
]
for (const f of files) {
  if (f.path.endsWith('.d.ts')) continue
  for (const [re, why] of forbidden) if (re.test(f.path)) errors.push(`${f.path}: ${why}`)
}
// The one deliberate non-library file: a static demo page served from the tarball by unpkg.com.
for (const f of files) if (/(^|\/)demos?\//.test(f.path) && f.path !== 'demo/index.html') errors.push(`${f.path}: only demo/index.html may ship`)
for (const req of ['package.json', 'README.md', 'LICENSE', 'demo/index.html']) if (!files.some((f) => f.path === req)) errors.push(`missing ${req}`)
if (info.unpackedSize > BUDGET.unpackedBytes) errors.push(`unpacked size ${info.unpackedSize} B > budget ${BUDGET.unpackedBytes} B`)
if (files.length > BUDGET.files) errors.push(`${files.length} files > budget ${BUDGET.files}`)

const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'package.json'), 'utf8'))
if (Object.keys(manifest.dependencies ?? {}).length) errors.push('dependencies must be empty')
for (const k of ['scripts', 'devDependencies', 'peerDependencies', 'overrides']) if (k in manifest) errors.push(`manifest must not contain "${k}"`)
if (manifest.sideEffects !== false) errors.push('sideEffects must be false')
if (manifest.version === '0.0.0') errors.push('version 0.0.0 cannot be published')

const readme = fs.readFileSync(path.join(dist, 'README.md'), 'utf8')
if (Buffer.byteLength(readme) > BUDGET.readmeBytes) errors.push(`README ${Buffer.byteLength(readme)} B > ${BUDGET.readmeBytes} B`)
const headings = readme.split('\n').filter((l) => /^#{1,3} /.test(l))
const dupes = headings.filter((h, i) => headings.indexOf(h) !== i)
if (dupes.length) errors.push(`README has duplicated headings: ${[...new Set(dupes)].join(', ')}`)
const relLinks = [...readme.matchAll(/\]\((?!https?:|#|mailto:)([^)]+)\)/g)].map((m) => m[1])
if (relLinks.length) errors.push(`README has relative links (broken on npm): ${relLinks.join(', ')}`)

const byType = {}
for (const f of files) {
  const t = f.path.endsWith('.d.ts') ? '.d.ts' : path.extname(f.path) || f.path
  byType[t] = (byType[t] ?? 0) + f.size
}
console.log(`pack-check: ${info.name}@${info.version} — ${files.length} files, ${(info.size / 1024).toFixed(1)} KB packed, ${(info.unpackedSize / 1024).toFixed(1)} KB unpacked`)
for (const [t, b] of Object.entries(byType).sort((a, b) => b[1] - a[1])) console.log(`  ${t.padEnd(14)} ${(b / 1024).toFixed(1).padStart(7)} KB`)
if (errors.length) {
  console.error('\npack-check failed:\n  ' + errors.join('\n  '))
  process.exit(1)
}
console.log('pack-check: OK')
