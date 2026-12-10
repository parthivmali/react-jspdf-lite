// API coverage gate: every jspdf + jspdf-autotable API item (docs/measurements/jspdf-api.json) must be
// mapped exactly once in scripts/compare/api-map.mjs; every new-API function named for a delivered
// milestone must exist in the built package. Writes docs/API_COVERAGE.md.
// When dist-lib/entries/compat.js exists it also reflects over the jsPDF-shaped compat class (prototype, instance,
// `internal`, static members, output types) and checks every row flagged `{ compat: true }` in api-map.mjs: a flagged
// member the class lacks fails the gate, and so does a member the class has whose row is not flagged.
// Flags: --release  also fail while any item is not yet delivered.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { EXTRA, ROWS } from './api-map.mjs'

const root = path.resolve(import.meta.dirname, '..', '..')
const inv = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'measurements', 'jspdf-api.json'), 'utf8'))
const DONE = new Set(['M1']) // milestones completed (update when a milestone closes)

// 1. Collect inventory keys.
const items = []
for (const [pkg, prefix] of [['jspdf', 'jspdf'], ['jspdf-autotable', 'autotable']]) {
  for (const [owner, members] of Object.entries(inv.types[pkg])) {
    if (members.__values) for (const v of members.__values) items.push(`${prefix}:${owner}=${v}`)
    for (const m of Object.keys(members)) if (!m.startsWith('__')) items.push(`${prefix}:${owner}.${m}`)
  }
}
const typedJsPDF = new Set(Object.keys(inv.types.jspdf.jsPDF))
for (const [k] of inv.runtime.instance) if (!typedJsPDF.has(k)) items.push(`runtime:instance.${k}`)
const instanceKeys = new Set(inv.runtime.instance.map(([k]) => k))
for (const [k] of inv.runtime.api) if (!instanceKeys.has(k) && !typedJsPDF.has(k)) items.push(`runtime:api.${k}`)
for (const [k] of inv.runtime.statics) if (!['arguments', 'caller'].includes(k)) items.push(`runtime:static.${k}`)
for (const k of inv.runtime.acroForm) items.push(`runtime:acroForm.${k}`)
for (const [k] of inv.runtime.context2d) items.push(`runtime:context2d.${k}`)
for (const [k] of inv.runtime.internal) items.push(`runtime:internal.${k}`)
for (const k of inv.runtime.internalPageSize) items.push(`runtime:pageSize.${k}`)
for (const k of inv.runtime.outputTypes) items.push(`runtime:output.${k}`)
items.push(...EXTRA)

// 2. Match items to rows (exact keys first, then Owner.* / Owner=* wildcards).
const exact = new Map()
const wild = new Map()
const errors = []
ROWS.forEach((row, i) => {
  for (const key of row[0].split(/\s+/)) {
    const target = key.endsWith('.*') || key.endsWith('=*') ? wild : exact
    if (target.has(key)) errors.push(`duplicate map key ${key}`)
    target.set(key, i)
  }
})
const rowOf = (item) => {
  if (exact.has(item)) return exact.get(item)
  const m = /^(.*?[.=])/.exec(item.replace(/^([a-z]+:[^.=]+)([.=]).*$/, '$1$2'))
  return m ? wild.get(m[1] + '*') : undefined
}
const unmapped = items.filter((it) => rowOf(it) === undefined)
for (const it of unmapped) errors.push(`unmapped: ${it}`)
const known = new Set(items)
for (const key of exact.keys()) if (!known.has(key)) errors.push(`map key not in inventory (typo or API removed): ${key}`)

// 3. New-API functions claimed for delivered milestones must exist in the built package.
const entries = ['index', 'compress', 'browser', 'node']
const exported = new Set()
for (const e of entries) {
  const file = path.join(root, 'dist-lib', 'entries', `${e}.js`)
  if (!fs.existsSync(file)) { errors.push(`dist-lib missing — run npm run build:lib`); break }
  for (const k of Object.keys(await import(pathToFileURL(file).href))) exported.add(k)
}
for (const [, ms, fns] of ROWS) {
  if (!DONE.has(ms)) continue
  for (const fn of fns.split(/\s+/).filter(Boolean)) if (!exported.has(fn)) errors.push(`${ms} claims "${fn}" but it is not exported`)
}

// 3b. The compat class: reflect over it and compare with the rows' { compat: true } flags.
const compatFile = path.join(root, 'dist-lib', 'entries', 'compat.js')
const compatStats = { built: fs.existsSync(compatFile), available: 0, verified: 0, declared: 0, rows: ROWS.filter((r) => r[4]?.compat === true).length }
if (compatStats.built) {
  const { jsPDF } = await import(pathToFileURL(compatFile).href)
  const doc = new jsPDF()
  /** true / false for members that can be reflected, undefined for types, options and behaviours (declared by the row). */
  const probe = (item) => {
    let m
    if ((m = /^jspdf:jsPDF\.(.+)$/.exec(item))) return m[1] === 'constructor' ? typeof jsPDF === 'function' : m[1] in doc || m[1] in jsPDF
    if ((m = /^runtime:(?:instance|api)\.(.+)$/.exec(item))) return m[1] in doc
    if ((m = /^runtime:static\.(.+)$/.exec(item))) return m[1] in jsPDF
    if ((m = /^runtime:internal\.(.+)$/.exec(item))) return m[1] in doc.internal
    if ((m = /^runtime:pageSize\.(.+)$/.exec(item))) return m[1] in doc.internal.pageSize
    if ((m = /^runtime:output\.(.+)$/.exec(item))) {
      // A type is supported when output() returns something or reports that this platform cannot do it.
      try { return doc.output(m[1]) !== null } catch (e) { return e?.code === 'E_PLATFORM' }
    }
    if (/^runtime:(acroForm|context2d)\./.test(item)) return false
    return undefined
  }
  for (const it of items) {
    const r = rowOf(it)
    if (r === undefined) continue
    const flagged = ROWS[r][4]?.compat === true
    const p = probe(it)
    if (flagged) {
      if (p === false) { errors.push(`row ${r + 1} claims compat support but the compat class lacks ${it}`); continue }
      compatStats.available++
      if (p === true) compatStats.verified++
      else compatStats.declared++
    } else if (p === true) errors.push(`the compat class provides ${it} but its row (${ROWS[r][1]}) is not flagged { compat: true } in api-map.mjs`)
  }
}

// 4. Report.
const perMs = {}
const byRow = new Map()
for (const it of items) {
  const r = rowOf(it)
  if (r === undefined) continue
  const ms = ROWS[r][1]
  perMs[ms] = (perMs[ms] ?? 0) + 1
  if (!byRow.has(r)) byRow.set(r, [])
  byRow.get(r).push(it)
}
const delivered = items.filter((it) => { const r = rowOf(it); return r !== undefined && DONE.has(ROWS[r][1]) }).length
let md = `# jsPDF + AutoTable API coverage\n\n> Generated by \`scripts/compare/api-coverage.mjs\` on ${new Date().toISOString().slice(0, 10)} from \`docs/measurements/jspdf-api.json\` (jspdf ${inv.versions.jspdf}, jspdf-autotable ${inv.versions['jspdf-autotable']}: types parsed with the TypeScript compiler + a live jsPDF instance). Do not edit by hand.\n\n`
md += `**${items.length} API items** (methods, properties, options, option values, runtime-only members). Unmapped: **${unmapped.length}**. Delivered in the new API so far: **${delivered}** (milestones ${[...DONE].join(', ')}). The jsPDF-shaped \`jspdf-lite/compat\` class grows with every milestone (see the Compat column); the release gate (\`--release\`) fails until all are delivered.\n\n`
md += compatStats.built
  ? `**In the jsPDF-shaped \`jspdf-lite/compat\` class today: ${compatStats.available} of ${items.length} items** (${compatStats.rows} rows flagged \`{ compat: true }\`): ${compatStats.verified} members verified by reflecting over the built class (prototype, instance, \`internal\`, statics, output types) and ${compatStats.declared} options, types and behaviours declared by their row and covered by \`tests/compat.test.ts\` and \`tests/differential.test.ts\`. The gate fails when a flagged member is missing or an unflagged member exists. Everything else arrives with its milestone; methods of later milestones are absent from the class, never stubbed.\n\n`
  : '`dist-lib/entries/compat.js` was not found, so the compat column below was not verified: run `npm run build:lib` first.\n\n'
md += `| Milestone | Items |\n|---|---:|\n${Object.entries(perMs).sort().map(([m, n]) => `| ${m}${DONE.has(m) ? ' ✅' : ''} | ${n} |`).join('\n')}\n\n## Mapping\n\n| Milestone | New API | Compat class | Note | jsPDF / AutoTable items |\n|---|---|:---:|---|---|\n`
for (const [r, its] of [...byRow].sort((a, b) => ROWS[a[0]][1].localeCompare(ROWS[b[0]][1]) || a[0] - b[0])) {
  const [, ms, fns, note = '', opts] = ROWS[r]
  md += `| ${ms}${DONE.has(ms) ? ' ✅' : ''} | ${fns ? fns.split(/\s+/).map((f) => `\`${f}\``).join(', ') : '—'} | ${opts?.compat ? '✅' : ''} | ${note.replaceAll('|', '\\|')} | ${its.map((i) => `\`${i.replace(/^[a-z]+:/, '')}\``).join(' ')} |\n`
}
fs.writeFileSync(path.join(root, 'docs', 'API_COVERAGE.md'), md)

console.log(`api-coverage: ${items.length} items, ${unmapped.length} unmapped, ${delivered} delivered; per milestone ${JSON.stringify(perMs)}`)
console.log(compatStats.built ? `api-coverage: compat class provides ${compatStats.available} items (${compatStats.verified} verified by reflection, ${compatStats.declared} declared), ${compatStats.rows} flagged rows` : 'api-coverage: dist-lib/entries/compat.js not built, compat column not verified')
if (process.argv.includes('--release') && delivered < items.length) errors.push(`${items.length - delivered} items not delivered yet`)
if (errors.length) {
  console.error('api-coverage failed:\n  ' + errors.slice(0, 80).join('\n  ') + (errors.length > 80 ? `\n  … ${errors.length - 80} more` : ''))
  process.exit(1)
}
