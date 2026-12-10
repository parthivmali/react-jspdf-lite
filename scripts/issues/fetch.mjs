// Downloads every issue (open and closed; pull requests excluded) of jspdf and jspdf-autotable from the
// public GitHub search API into .compare/issues/<pkg>.issues.json (§2.4). The list endpoint stops at
// 1,000 results, so the search walks forward by creation date in windows of ≤ 1,000. Waits when the
// anonymous search limit (10/min) is reached; set GITHUB_TOKEN to go faster. Only public data is requested.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const REPOS = { jspdf: 'parallax/jsPDF', 'jspdf-autotable': 'simonbengtsson/jsPDF-AutoTable' }
const outDir = path.join(root, '.compare', 'issues')
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'jspdf-lite-issue-ledger' }
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(url) {
  for (;;) {
    const res = await fetch(url, { headers })
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get('x-ratelimit-reset') ?? 0) * 1000
      const wait = Math.max(5_000, reset - Date.now() + 2_000)
      console.log(`rate limited, waiting ${Math.round(wait / 1000)} s`)
      await sleep(wait)
      continue
    }
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status} ${await res.text()}`)
    return res.json()
  }
}

fs.mkdirSync(outDir, { recursive: true })
const summary = {}
for (const [pkg, repo] of Object.entries(REPOS)) {
  const byNumber = new Map()
  let from = '2000-01-01T00:00:00Z'
  let total
  for (;;) {
    let last
    let windowCount = 0
    for (let page = 1; page <= 10; page++) {
      const q = encodeURIComponent(`repo:${repo} type:issue created:>=${from}`)
      const j = await get(`https://api.github.com/search/issues?q=${q}&sort=created&order=asc&per_page=100&page=${page}`)
      total ??= j.total_count
      for (const i of j.items) {
        byNumber.set(i.number, {
          number: i.number, title: i.title, state: i.state, comments: i.comments,
          reactions: i.reactions?.total_count ?? 0, labels: i.labels.map((l) => l.name),
          createdAt: i.created_at, closedAt: i.closed_at, url: i.html_url,
        })
        last = i.created_at
      }
      windowCount += j.items.length
      console.log(`${pkg}: from ${from.slice(0, 10)} page ${page}: ${j.items.length} (collected ${byNumber.size}/${total})`)
      if (j.items.length < 100) break
    }
    // Fewer than 1,000 in this window → done; otherwise continue from the last creation time
    // (inclusive, duplicates are merged by issue number).
    if (windowCount < 1000 || !last) break
    from = last
  }
  const all = [...byNumber.values()].sort((a, b) => a.number - b.number)
  fs.writeFileSync(path.join(outDir, `${pkg}.issues.json`), JSON.stringify({ repo, fetched: new Date().toISOString(), total, issues: all }, null, 1))
  summary[pkg] = { collected: all.length, reported: total, open: all.filter((i) => i.state === 'open').length }
}
console.log('done', JSON.stringify(summary))
