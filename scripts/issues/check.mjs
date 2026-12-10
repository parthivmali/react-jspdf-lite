// issues:check (§5.2). Fails when:
//  - an entry has an invalid decision, or `covered` without tests, or a missing reason;
//  - a `covered` entry lists a test id that no test in tests/ contains;
//  - a test names an issue id (e.g. "[jspdf#123]") that is not in the ledger;
//  - (with --release) any entry is still `unclassified`, or the downloaded issue list has issues
//    missing from the ledger (re-sync with scripts/issues/build-ledger.mjs).
// Prints totals per decision, class and milestone for STATUS.md and the final report.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const ledger = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'issues', 'ledger.json'), 'utf8'))
const release = process.argv.includes('--release')
// 'planned': triaged to the milestone that delivers its area, with the regression test still to
// write. Like 'unclassified', it is not allowed at release.
const DECISIONS = new Set(['covered', 'not-applicable', 'out-of-scope', 'cannot-reproduce', 'planned', 'unclassified'])
const MILESTONES = new Set(['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'])

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
const testText = walk(path.join(root, 'tests')).filter((f) => f.endsWith('.test.ts')).map((f) => fs.readFileSync(f, 'utf8')).join('\n')

const errors = []
const ids = new Set()
for (const e of ledger) {
  if (ids.has(e.id)) errors.push(`duplicate ledger id ${e.id}`)
  ids.add(e.id)
  if (!DECISIONS.has(e.decision)) errors.push(`${e.id}: invalid decision "${e.decision}"`)
  if (e.decision === 'covered') {
    if (!Array.isArray(e.tests) || e.tests.length === 0) errors.push(`${e.id}: covered but no tests listed`)
    for (const t of e.tests ?? []) if (!testText.includes(t)) errors.push(`${e.id}: test "${t}" not found in tests/`)
  }
  if (['not-applicable', 'out-of-scope', 'cannot-reproduce'].includes(e.decision) && !e.reason) errors.push(`${e.id}: ${e.decision} needs a reason`)
  if (e.decision === 'planned' && (!MILESTONES.has(e.milestone) || !e.class)) errors.push(`${e.id}: planned needs a milestone (M1–M7) and a class`)
  if (e.duplicateOf && !e.duplicateOf.includes('#') && !e.duplicateOf.startsWith('GHSA')) errors.push(`${e.id}: duplicateOf must be an issue id`)
  if (e.decision === 'out-of-scope' && !e.decisionDate) errors.push(`${e.id}: out-of-scope needs the user's decisionDate`)
}
for (const m of testText.matchAll(/\[((?:jspdf|jspdf-autotable)#\d+|GHSA-[\w-]+)\]/g)) {
  if (!ids.has(m[1])) errors.push(`a test references ${m[1]}, which is not in the ledger`)
}
if (release) {
  for (const pkg of ['jspdf', 'jspdf-autotable']) {
    const file = path.join(root, '.compare', 'issues', `${pkg}.issues.json`)
    if (!fs.existsSync(file)) { errors.push(`re-sync needed: ${file} missing`); continue }
    for (const i of JSON.parse(fs.readFileSync(file, 'utf8')).issues) if (!ids.has(`${pkg}#${i.number}`)) errors.push(`not in ledger: ${pkg}#${i.number}`)
  }
}

const tally = (key) => ledger.reduce((m, e) => ((m[e[key] ?? '—'] = (m[e[key] ?? '—'] ?? 0) + 1), m), {})
const byDecision = tally('decision')
console.log(`issues:check — ${ledger.length} entries`)
console.log(`  by decision: ${JSON.stringify(byDecision)}`)
console.log(`  by class:    ${JSON.stringify(tally('class'))}`)
if (release && byDecision.unclassified) errors.push(`${byDecision.unclassified} entries are still unclassified (not allowed at release)`)
if (release && byDecision.planned) errors.push(`${byDecision.planned} entries are planned but not yet covered by a test (not allowed at release)`)
console.log(`  by milestone (planned): ${JSON.stringify(ledger.filter((e) => e.decision === 'planned').reduce((m, e) => ((m[e.milestone] = (m[e.milestone] ?? 0) + 1), m), {}))}`)
if (errors.length) {
  console.error('issues:check failed:\n  ' + errors.slice(0, 50).join('\n  ') + (errors.length > 50 ? `\n  … ${errors.length - 50} more` : ''))
  process.exit(1)
}
