// Performance lock (§14.2): re-runs the jspdf-lite benchmark at the mid and large scales and compares it
// with the committed baseline (docs/measurements/bench.json). Fails when jspdf-lite is > 10% slower or
// uses > 15% more peak memory — but only if a confirmation run shows the same (machine noise).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'measurements', 'bench.json'), 'utf8'))
const LIMITS = { time: 1.10, memory: 1.15 }
const scales = ['10000', '100000']

function measure() {
  const tmp = path.join(os.tmpdir(), `jspdf-lite-bench-${process.pid}.json`)
  execFileSync(process.execPath, [path.join(import.meta.dirname, 'bench.mjs'), '--libs', 'jspdf-lite', '--scales', scales.join(','), '--out', tmp], { stdio: 'ignore' })
  const r = JSON.parse(fs.readFileSync(tmp, 'utf8')).results
  fs.rmSync(tmp)
  return r
}

function compare(current) {
  const problems = []
  for (const row of current) {
    const base = baseline.results.find((b) => b.lib === 'jspdf-lite' && b.lines === row.lines)
    if (!base) { problems.push(`no baseline for ${row.lines} lines`); continue }
    const t = row.ms / base.ms
    const m = row.peakRssMB / base.peakRssMB
    console.log(`${row.lines} lines: time ${row.ms} ms (baseline ${base.ms}, ×${t.toFixed(2)}), memory ${row.peakRssMB} MB (baseline ${base.peakRssMB}, ×${m.toFixed(2)})`)
    if (t > LIMITS.time) problems.push(`${row.lines} lines: ${((t - 1) * 100).toFixed(0)}% slower than baseline`)
    if (m > LIMITS.memory) problems.push(`${row.lines} lines: ${((m - 1) * 100).toFixed(0)}% more memory than baseline`)
  }
  return problems
}

let problems = compare(measure())
if (problems.length) {
  console.log('possible regression — confirming with a second run')
  problems = compare(measure())
}
if (problems.length) {
  console.error('bench-regression failed:\n  ' + problems.join('\n  ') + `\nBaseline from ${baseline.env.date} on ${baseline.env.cpu}. If intended, re-run \`npm run bench\` and note it in CHANGELOG.md.`)
  process.exit(1)
}
console.log('bench-regression: within limits')
