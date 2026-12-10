// Runs the jobs of .github/workflows/ci.yml on this machine (no Docker or GitHub needed), so CI can be
// exercised before the repository is pushed. Usage:
//   node scripts/ci-local.mjs              check + time zones + browsers + full-size tests
//   node scripts/ci-local.mjs --nightly    also mutation testing, comparison and issue re-sync
//   node scripts/ci-local.mjs --only check,browsers
// Prints a summary table and exits non-zero if any job failed.
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const nightly = args.includes('--nightly')
const onlyIdx = args.indexOf('--only')
const only = onlyIdx >= 0 ? new Set((args[onlyIdx + 1] ?? '').split(',')) : null

/** Mirrors the workflow: one entry per job (matrix cells expanded where they run locally). */
const jobs = [
  { name: 'check', cmd: 'npm run check' },
  { name: 'audit', cmd: 'npm audit --audit-level=low' },
  ...['UTC', 'America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe'].map((tz) => ({ name: `tz:${tz}`, group: 'timezones', cmd: 'npm test', env: { TZ: tz } })),
  { name: 'consumers', cmd: 'npm run build:lib && npm run consumers' },
  { name: 'browsers', cmd: 'npm run test:browser' },
  { name: 'test:full', cmd: 'npm run test:full' },
  ...(nightly
    ? [
        { name: 'mutation', cmd: 'npm run mutation' },
        { name: 'compare', cmd: 'npm run compare' },
        { name: 'issues', cmd: 'npm run issues:fetch && npm run issues:sync && npm run issues:check' },
      ]
    : []),
]

const results = []
for (const job of jobs) {
  if (only && !only.has(job.name) && !only.has(job.group ?? '')) continue
  const t0 = Date.now()
  console.log(`\n=== ${job.name}: ${job.cmd}`)
  const r = spawnSync(job.cmd, { cwd: root, stdio: 'inherit', shell: true, env: { ...process.env, CI: '1', ...job.env } })
  results.push({ job: job.name, ok: r.status === 0, seconds: Math.round((Date.now() - t0) / 100) / 10 })
}

console.log('\nJob                          Result  Time')
for (const r of results) console.log(`${r.job.padEnd(28)} ${r.ok ? 'pass' : 'FAIL'}    ${r.seconds}s`)
console.log(`\nNot run locally: the Linux/Windows × Node 22/24 matrix (this machine: ${process.platform}, Node ${process.version}).`)
process.exit(results.every((r) => r.ok) ? 0 : 1)
