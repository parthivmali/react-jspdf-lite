// Benchmark orchestrator (§3, §13): each library × scale runs in a fresh process, median of 5 runs.
// Writes docs/measurements/bench.json. `--libs jspdf-lite` limits libraries; `--scales 10000` limits scales.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1].split(',') : def }
const libs = arg('--libs', ['jspdf-lite', 'jspdf'])
const scales = arg('--scales', ['1000', '10000', '100000']).map(Number)
const RUNS = Number(arg('--runs', ['5'])[0])
const out = arg('--out', [path.join(root, 'docs', 'measurements', 'bench.json')])[0]

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
const results = []
for (const lines of scales) {
  for (const lib of libs) {
    const runs = []
    for (let r = 0; r < RUNS; r++) {
      const json = execFileSync(process.execPath, ['--expose-gc', path.join(import.meta.dirname, 'run-one.mjs'), lib, String(lines)], { encoding: 'utf8', maxBuffer: 1 << 26 })
      const res = JSON.parse(json.trim().split('\n').pop())
      if (!res.ok) throw new Error(`${lib} @ ${lines}: wrong output (pages ${res.pages})`)
      runs.push(res)
    }
    const row = {
      lib, lines,
      ms: Math.round(median(runs.map((x) => x.ms)) * 10) / 10,
      loadMs: Math.round(median(runs.map((x) => x.loadMs)) * 10) / 10,
      peakRssMB: Math.round(median(runs.map((x) => x.peakRssMB)) * 10) / 10,
      outputKB: Math.round(median(runs.map((x) => x.bytes)) / 1024),
      pages: runs[0].pages,
    }
    results.push(row)
    console.log(JSON.stringify(row))
  }
}
const env = { date: new Date().toISOString().slice(0, 10), node: process.version, os: `${os.type()} ${os.release()}`, cpu: os.cpus()[0]?.model, runs: RUNS, task: 'text report: N lines, 40 per page, filled header bar per page, Flate-compressed' }
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, JSON.stringify({ env, results }, null, 2) + '\n')
