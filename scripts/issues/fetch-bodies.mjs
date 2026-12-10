// Fetches the description (body) of ledger issues that are still `unclassified`, because their titles
// alone are not enough to decide. Public GitHub REST API; resumable; waits for the rate-limit reset.
// Output: .compare/issues/bodies.json ({ id: { title, body, labels } }). Set GITHUB_TOKEN to go faster.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const REPOS = { jspdf: 'parallax/jsPDF', 'jspdf-autotable': 'simonbengtsson/jsPDF-AutoTable' }
const out = path.join(root, '.compare', 'issues', 'bodies.json')
const ledger = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'issues', 'ledger.json'), 'utf8'))
const bodies = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {}
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'jspdf-lite-issue-ledger' }
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const todo = ledger.filter((e) => e.decision === 'unclassified' && e.id.includes('#') && !bodies[e.id])
console.log(`${todo.length} issue bodies to fetch`)
for (const e of todo) {
  const [pkg, num] = e.id.split('#')
  for (;;) {
    const res = await fetch(`https://api.github.com/repos/${REPOS[pkg]}/issues/${num}`, { headers })
    if (res.status === 403 || res.status === 429) {
      const wait = Math.max(5_000, Number(res.headers.get('x-ratelimit-reset') ?? 0) * 1000 - Date.now() + 5_000)
      console.log(`rate limited, waiting ${Math.round(wait / 60000)} min`)
      await sleep(wait)
      continue
    }
    if (!res.ok) throw new Error(`${e.id}: HTTP ${res.status}`)
    const j = await res.json()
    bodies[e.id] = { title: j.title, body: String(j.body ?? '').slice(0, 2000), labels: j.labels.map((l) => l.name) }
    fs.writeFileSync(out, JSON.stringify(bodies, null, 1))
    console.log(`${e.id} ok (remaining ${res.headers.get('x-ratelimit-remaining')})`)
    break
  }
}
console.log(`done: ${Object.keys(bodies).length} bodies`)
