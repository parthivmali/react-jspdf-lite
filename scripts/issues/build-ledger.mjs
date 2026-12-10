// Builds / re-syncs tests/issues/ledger.json (§5.2) from .compare/issues/*.issues.json plus the
// security advisories. Existing decisions are preserved; new issues are added as `unclassified` with a
// suggested class from their title (a suggestion only: a person or Claude must confirm each one).
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const ledgerFile = path.join(root, 'tests', 'issues', 'ledger.json')
const existing = fs.existsSync(ledgerFile) ? JSON.parse(fs.readFileSync(ledgerFile, 'utf8')) : []
const byId = new Map(existing.map((e) => [e.id, e]))

// Ordered: first match wins.
const CLASSES = [
  ['SECURITY', /\b(xss|vulnerab|cve|security|inject|exploit|sanitiz|dompurify)/i],
  ['HTML', /\bhtml\b|html2canvas|fromhtml|addhtml|\bdom\b|css/i],
  ['TABLE', /autotable|\btable|\bcell|\brow(s|span)?\b|\bcolumn|colspan|rowspan|header|footer/i],
  ['FONT', /\bfont|unicode|utf-?8|utf-?16|chinese|japanese|korean|arabic|hebrew|\brtl\b|emoji|cyrillic|thai|hindi|greek|turkish|vietnamese|ttf|glyph|charset|encoding|special char/i],
  ['IMAGE', /\bimage|\bimg\b|png|jpe?g|\bgif|\bsvg|\bbmp|webp|addimage|canvg|logo|picture|photo/i],
  ['FORMS', /acroform|form field|checkbox|radio ?button|textfield|combo ?box|list ?box/i],
  ['ENCRYPT', /encrypt|password|permission/i],
  ['CONTEXT2D', /context2d|\bcanvas/i],
  ['TEXT', /\btext|splittexttosize|\balign|justify|wrap|line ?height|word|letter|baseline|underline|strike/i],
  ['TYPES', /typescript|\btypes?\b|d\.ts|typings/i],
  ['BUNDLER', /webpack|\bvite\b|rollup|\besm\b|commonjs|\bcjs\b|require\(|\bimport|angular|react|vue|next\.?js|nuxt|svelte|\bssr\b|node(\.js)?\b|electron|ionic|cordova|browserify|bower|\bmodule/i],
  ['PERF', /slow|memory|performance|large|huge|\bcrash|freez|hang|timeout|out of memory|invalid string length|maximum call stack/i],
  ['OUTPUT', /\bsave|download|output|blob|data ?ur[il]|iphone|\bios\b|safari|chrome|firefox|\bie\b|edge|print|open in new|window/i],
  ['GRAPHICS', /\bline|\brect|circle|ellipse|color|colour|opacity|gradient|pattern|dash|transform|rotate|scale|clip|shape|draw/i],
  ['PAGE', /\bpage|addpage|orientation|landscape|portrait|format|margin|a4|letter/i],
  ['METADATA', /metadata|propert|title|author|outline|bookmark|link|annotation|viewer|javascript|addjs/i],
  ['QUESTION', /how (to|can|do)|question|help|is it possible|possible to|example|documentation|docs/i],
]
const classify = (title) => CLASSES.find(([, re]) => re.test(title))?.[0] ?? 'OTHER'

const ADVISORIES = [
  ['GHSA-wfv2-pwc8-crg5', 'HTML injection via output() new-window options (CVE-2026-31938)', 'M1', 'RT-SEC-OUTPUT-HTML'],
  ['GHSA-7x6v-j9x4-qf24', 'PDF object injection via FreeText annotation color (CVE-2026-31898)', 'M4', 'RT-SEC-STRING-INJECT'],
  ['GHSA-p5xg-68wr-hm3m', 'AcroForm RadioButton AS property JS injection (CVE-2026-25940)', 'M5', 'RT-SEC-FORMS-JS'],
  ['GHSA-9vjf-qc39-jprp', 'PDF object injection via addJS (CVE-2026-25755)', 'M4', 'RT-SEC-JS'],
  ['GHSA-67pg-wm7f-q7fj', 'DoS via oversized GIF dimensions (CVE-2026-25535)', 'M5', 'RT-SEC-IMG-DIMS'],
  ['GHSA-pqxr-3g65-p328', 'AcroForm ChoiceField JS injection (CVE-2026-24737)', 'M5', 'RT-SEC-FORMS-JS'],
  ['GHSA-95fx-jjr5-f39c', 'DoS via BMP dimensions (CVE-2026-24133)', 'M5', 'RT-SEC-IMG-DIMS'],
  ['GHSA-vm32-vv63-w422', 'XMP metadata injection via addMetadata (CVE-2026-24043)', 'M4', 'RT-SEC-XMP'],
  ['GHSA-cjw8-79x6-5cj4', 'addJS module state shared between requests (CVE-2026-24040)', 'M1', 'RT-SEC-STATE'],
  ['GHSA-f8cm-6447-x5h2', 'Path traversal / local file inclusion in Node build (CVE-2025-68428)', 'M3', 'RT-SEC-LFI'],
  ['GHSA-8mvj-3j78-4qmw', 'Corrupt PNG infinite loop (CVE-2025-57810)', 'M2', 'RT-SEC-PNG-LOOP'],
  ['GHSA-w532-jxjh-hjhj', 'ReDoS via data URL (CVE-2025-29907)', 'M2', 'RT-SEC-REDOS'],
  ['GHSA-57f3-gghm-9mhc', 'ReDoS in addImage (CVE-2021-23353)', 'M2', 'RT-SEC-REDOS'],
  ['GHSA-vh59-v9r5-4mh4', 'XSS via html() (CVE-2020-7690)', 'M6', 'RT-SEC-HTML'],
  ['GHSA-3q6f-8grx-pr4v', 'XSS: nested script tags bypass the html() filter (CVE-2020-7691)', 'M6', 'RT-SEC-HTML'],
]

const out = []
const counts = {}
for (const [id, title, milestone, test] of ADVISORIES) {
  const prev = byId.get(id)
  out.push(prev ?? { id, title, state: 'advisory', class: 'SECURITY', milestone, plannedTest: test, decision: 'unclassified' })
}
for (const pkg of ['jspdf', 'jspdf-autotable']) {
  const file = path.join(root, '.compare', 'issues', `${pkg}.issues.json`)
  if (!fs.existsSync(file)) { console.error(`missing ${file} — run node scripts/issues/fetch.mjs`); process.exit(1) }
  const { issues, fetched } = JSON.parse(fs.readFileSync(file, 'utf8'))
  counts[pkg] = { issues: issues.length, fetched }
  for (const i of issues) {
    const id = `${pkg}#${i.number}`
    const prev = byId.get(id)
    const base = { id, title: i.title, state: i.state, comments: i.comments, reactions: i.reactions, url: i.url }
    if (prev) out.push({ ...prev, ...base })
    else out.push({ ...base, class: classify(i.title), decision: 'unclassified' })
  }
}
fs.mkdirSync(path.dirname(ledgerFile), { recursive: true })
fs.writeFileSync(ledgerFile, JSON.stringify(out, null, 1) + '\n')
const added = out.length - existing.length
console.log(`ledger: ${out.length} entries (${added >= 0 ? '+' : ''}${added}) — ${JSON.stringify(counts)}`)
