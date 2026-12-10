// Clean-install bundler matrix (PACKAGE_RECREATION.md §8.2 / §15.4).
//
// Packs dist-lib/ (run `npm run build:lib` first) and installs the tarball, never a link, into fresh
// consumer projects in a temp dir outside the repo. The templates live in tests/consumers/<name>/
// (files ending in .tpl are copied without the suffix; _shared/ files are copied in where needed):
//   node-esm, node-require        Node ESM import and CommonJS require(esm) of every subpath
//   ts-bundler/node16/nodenext    strict tsc, skipLibCheck: false (node16/nodenext also emit and run)
//   vite, webpack, rollup, esbuild  browser app built and run in headless Chromium; tree-shaking probe
//   next                          App Router: `next build`, `next start`, GET /api/pdf, client page in Chromium
// Every PDF is checked for structure (header, xref offsets, trailer) and parsed with pdf.js. Every
// consumer must have exactly one jspdf-lite package in its tree, installed from the tarball, with no
// dependencies. Bundles that only use createPdf/text/toBytes must not contain the deflate marker 65521.
//
// Usage: node scripts/consumer-smoke.mjs [--only vite,next] [--jobs 4] [--keep] [--no-cache]
//   --only      run a subset (comma-separated consumer names)
//   --jobs      consumers run in parallel (default 4)
//   --keep      keep the temp dir for debugging
//   --no-cache  use a throwaway npm cache instead of .compare/npm-cache
import { spawn, execFile } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { clearTimeout } from 'node:timers'

const root = path.resolve(import.meta.dirname, '..')
const dist = path.join(root, 'dist-lib')
const templates = path.join(root, 'tests', 'consumers')
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc')
const isWin = process.platform === 'win32'
const MARKER = '65521' // Adler-32 modulus: present only in the deflate module (codec/deflate.js)

const CONSUMERS = [
  { name: 'node-esm', kind: 'node', script: 'smoke.mjs', expect: 'Hello from Node ESM' },
  { name: 'node-require', kind: 'node', script: 'smoke.cjs', expect: 'Hello from Node require(esm)' },
  { name: 'ts-bundler', kind: 'ts' },
  { name: 'ts-node16', kind: 'ts', run: true },
  { name: 'ts-nodenext', kind: 'ts', run: true, cjs: true },
  { name: 'vite', kind: 'bundler', serve: 'dist', expect: 'Hello from Vite' },
  { name: 'webpack', kind: 'bundler', serve: '.', expect: 'Hello from webpack' },
  { name: 'rollup', kind: 'bundler', serve: '.', expect: 'Hello from Rollup' },
  { name: 'esbuild', kind: 'bundler', serve: '.', expect: 'Hello from esbuild' },
  { name: 'next', kind: 'next' },
]
const SHARED = { node: [], ts: ['usage.ts.tpl'], bundler: ['app.js', 'treeshake.js'], next: [] }
const COLUMNS = [['name', 'consumer'], ['install', 'install'], ['build', 'types/build'], ['runtime', 'runtime'], ['treeshake', 'tree-shake'], ['time', 'time']]

// ---------------------------------------------------------------------------------------------- args

function parseArgs(argv) {
  const opts = { only: null, jobs: 4, keep: false, cache: true }
  for (let i = 0; i < argv.length; i++) {
    const [key, inline] = argv[i].split(/=(.*)/s)
    const value = () => {
      const v = inline ?? argv[++i]
      if (v === undefined) throw new Error(`${key} needs a value`)
      return v
    }
    if (key === '--only') opts.only = value().split(',').map((s) => s.trim()).filter(Boolean)
    else if (key === '--jobs') opts.jobs = Math.max(1, Number.parseInt(value(), 10) || 1)
    else if (key === '--keep') opts.keep = true
    else if (key === '--no-cache') opts.cache = false
    else throw new Error(`unknown option ${argv[i]} (use --only a,b --jobs N --keep --no-cache)`)
  }
  if (opts.only) {
    const unknown = opts.only.filter((n) => !CONSUMERS.some((c) => c.name === n))
    if (unknown.length) throw new Error(`unknown consumer(s): ${unknown.join(', ')}. Known: ${CONSUMERS.map((c) => c.name).join(', ')}`)
  }
  return opts
}

// ------------------------------------------------------------------------------------------ processes

const secs = (ms) => `${(ms / 1000).toFixed(1)}s`
const tail = (s, n = 40) => s.trim().split(/\r?\n/).slice(-n).join('\n')
const quote = (a) => (/[\s"]/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a)

// The child env drops npm's script variables (npm_config_*, npm_package_*, …) so `npm run consumers`
// cannot leak the repo's config into the consumers' installs.
function childEnv(extra = {}) {
  const env = {}
  for (const [k, v] of Object.entries(process.env)) if (!/^(npm_|init_cwd$)/i.test(k)) env[k] = v
  return { ...env, ...extra }
}

function killTree(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    if (isWin) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => resolve())
    else {
      try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') }
      resolve()
    }
  })
}

const live = new Set()

// Runs a command; rejects with the output tail on a non-zero exit or timeout. npm is a .cmd shim on
// Windows and needs a shell (one quoted command string); node is spawned directly (spaces in its path).
function exec(cmd, args, { cwd, env, timeout = 10 * 60_000, shell = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = shell
      ? spawn([cmd, ...args].map(quote).join(' '), { cwd, env: childEnv(env), shell: true, windowsHide: true, detached: !isWin })
      : spawn(cmd, args, { cwd, env: childEnv(env), windowsHide: true, detached: !isWin })
    live.add(child)
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => { stdout += d })
    child.stderr.on('data', (d) => { stderr += d })
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; void killTree(child) }, timeout)
    child.on('error', (e) => { clearTimeout(timer); live.delete(child); reject(e) })
    child.on('close', (code) => {
      clearTimeout(timer)
      live.delete(child)
      const what = `${path.basename(cmd)} ${args.map((a) => (path.isAbsolute(a) ? path.basename(a) : a)).join(' ')}`
      if (timedOut) reject(new Error(`${what}: timed out after ${secs(timeout)}\n${tail(stdout + stderr)}`))
      else if (code !== 0) reject(new Error(`${what}: exit ${code}\n${tail(stdout + '\n' + stderr)}`))
      else resolve({ stdout, stderr })
    })
  })
}

let npmCache = ''
const npm = (args, cwd) => exec('npm', args, {
  cwd, shell: isWin,
  env: { npm_config_cache: npmCache, npm_config_prefer_offline: 'true', npm_config_update_notifier: 'false', npm_config_loglevel: 'error' },
})
const node = (args, cwd, opts = {}) => exec(process.execPath, args, { cwd, ...opts })

// -------------------------------------------------------------------------------------------- files

function copyTemplate(from, to) {
  fs.mkdirSync(to, { recursive: true })
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name)
    if (entry.isDirectory()) copyTemplate(src, path.join(to, entry.name))
    else fs.copyFileSync(src, path.join(to, entry.name.replace(/\.tpl$/, '')))
  }
}

function listFiles(dir, re = /\.(m|c)?js$/) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && re.test(e.name))
    .map((e) => path.join(e.parentPath, e.name))
}

const readAll = (files) => files.map((f) => fs.readFileSync(f, 'latin1')).join('\n')
const kb = (n) => `${(n / 1024).toFixed(1)} KB`

// ------------------------------------------------------------------------------------- PDF checks

let pdfjs
async function readText(bytes) {
  pdfjs ??= import('pdfjs-dist/legacy/build/pdf.mjs')
  const lib = await pdfjs
  const task = lib.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, isEvalSupported: false, verbosity: 0 })
  const pdf = await task.promise
  let text = ''
  for (let i = 1; i <= pdf.numPages; i++) {
    const content = await (await pdf.getPage(i)).getTextContent()
    text += content.items.map((it) => it.str ?? '').join('') + '\n'
  }
  const pages = pdf.numPages
  await task.destroy()
  return { text, pages }
}

// Structure (header, startxref -> xref, every in-use xref offset -> "N 0 obj", trailer /Size) and a
// pdf.js parse that must find the expected text (which also proves compressed streams inflate).
async function checkPdf(bytes, expect) {
  const s = Buffer.from(bytes).toString('latin1')
  if (!/^%PDF-\d\.\d\r?\n/.test(s)) throw new Error(`bad header ${JSON.stringify(s.slice(0, 12))}`)
  const sx = /startxref\r?\n(\d+)\r?\n%%EOF\r?\n?$/.exec(s)
  if (!sx) throw new Error('missing startxref/%%EOF at the end')
  const xrefAt = Number(sx[1])
  const head = /^xref\r?\n0 (\d+)\r?\n/.exec(s.slice(xrefAt))
  if (!head) throw new Error(`startxref ${xrefAt} does not point at an xref table`)
  const count = Number(head[1])
  let at = xrefAt + head[0].length
  for (let i = 0; i < count; i++, at += 20) {
    const entry = s.slice(at, at + 20)
    if (!/^\d{10} \d{5} [nf](\r\n| \n| \r)$/.test(entry)) throw new Error(`bad xref entry ${i}`)
    if (entry[17] === 'n' && !s.startsWith(`${i} 0 obj`, Number(entry.slice(0, 10)))) throw new Error(`xref entry ${i} does not point at its object`)
  }
  const size = /trailer\s*<<[^]*?\/Size (\d+)/.exec(s.slice(at))
  if (!size || Number(size[1]) !== count) throw new Error('trailer /Size does not match the xref table')
  const { text, pages } = await readText(bytes)
  if (pages < 1) throw new Error('pdf.js found no pages')
  if (!text.includes(expect)) throw new Error(`pdf.js text ${JSON.stringify(text.trim().slice(0, 80))} lacks ${JSON.stringify(expect)}`)
  return `${bytes.length} B`
}

// ------------------------------------------------------------------------------------- dependency tree

// Exactly one package from us (jspdf-lite), installed from the tarball (not a link), with no dependencies.
function checkTree(dir, version) {
  const lock = JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8'))
  const paths = Object.keys(lock.packages).filter((p) => p !== '')
  const ours = paths.filter((p) => /(^|\/)node_modules\/jspdf-lite(\/|$)/.test(p))
  if (ours.length !== 1 || ours[0] !== 'node_modules/jspdf-lite') throw new Error(`expected exactly node_modules/jspdf-lite, got ${ours.join(', ') || 'none'}`)
  const entry = lock.packages['node_modules/jspdf-lite']
  if (entry.link) throw new Error('jspdf-lite is installed as a link')
  if (!/\.tgz$/.test(entry.resolved ?? '')) throw new Error(`jspdf-lite resolved from ${entry.resolved}, not the tarball`)
  for (const k of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    if (Object.keys(entry[k] ?? {}).length) throw new Error(`jspdf-lite has ${k}: ${Object.keys(entry[k]).join(', ')}`)
  }
  const installed = path.join(dir, 'node_modules', 'jspdf-lite')
  if (fs.lstatSync(installed).isSymbolicLink()) throw new Error('node_modules/jspdf-lite is a symlink')
  const pkg = JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8'))
  if (pkg.version !== version) throw new Error(`installed ${pkg.version}, packed ${version}`)
  return paths.length
}

// ---------------------------------------------------------------------------------------- browser

let browserPromise
const getBrowser = () => (browserPromise ??= import('playwright').then(({ chromium }) => chromium.launch()))

// Loads the page, waits for #result[data-status], and validates the PDF the page put in data-pdf.
async function checkPage(url, expect) {
  const context = await (await getBrowser()).newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon\.ico/.test(m.location().url ?? '')) errors.push(m.text()) })
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 60_000 })
    const el = await page.waitForSelector('#result[data-status]', { timeout: 30_000 })
    const [status, b64, msg] = await Promise.all([el.getAttribute('data-status'), el.getAttribute('data-pdf'), el.textContent()])
    if (status !== 'ok') throw new Error(`page reported: ${msg}`)
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`)
    const bytes = Buffer.from(b64 ?? '', 'base64')
    if (!msg.startsWith('%PDF-') || !msg.includes(`${bytes.length} bytes`)) throw new Error(`page text ${JSON.stringify(msg)} does not match the PDF`)
    return await checkPdf(bytes, expect)
  } catch (e) {
    if (errors.length && !/page errors/.test(e.message)) e.message += `\npage errors: ${errors.join(' | ')}`
    throw e
  } finally {
    await context.close()
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }

function serveStatic(dir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
      if (pathname === '/favicon.ico') return void res.writeHead(204).end()
      const file = path.join(dir, pathname.endsWith('/') ? `${pathname}index.html` : pathname)
      if (!file.startsWith(dir + path.sep)) return void res.writeHead(403).end()
      fs.readFile(file, (err, data) => {
        if (err) return void res.writeHead(404).end()
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' }).end(data)
      })
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}/`,
      close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()) }),
    }))
  })
}

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer()
  s.on('error', reject)
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) })
})

// ---------------------------------------------------------------------------------------- consumers

// Text-only probe must exclude deflate and the browser helpers but contain the library (not vacuous);
// the app bundle, which imports /compress, must contain the marker (proves this minifier keeps it).
function checkTreeShake(probeFiles, appFiles, { browserHelpers = false } = {}) {
  if (!probeFiles.length) throw new Error('no tree-shaking probe bundle')
  const probe = readAll(probeFiles)
  if (probe.includes(MARKER)) throw new Error(`text-only bundle contains the deflate marker ${MARKER}`)
  if (!browserHelpers && probe.includes('noopener')) throw new Error('text-only bundle contains the browser helpers')
  if (!probe.includes('Helvetica')) throw new Error('text-only bundle does not contain the library')
  if (!readAll(appFiles).includes(MARKER)) throw new Error(`positive control: the bundle that imports /compress lacks ${MARKER}`)
  return kb(Buffer.byteLength(probe, 'latin1'))
}

async function runNode(c, dir) {
  const { stdout, stderr } = await node([c.script], dir)
  if (/ExperimentalWarning/.test(stderr)) c.notes.push(`stderr: ${tail(stderr, 3)}`)
  if (!/^jspdf-lite@\S+ \d+ bytes$/m.test(stdout)) throw new Error(`unexpected output: ${stdout.trim()}`)
  return checkPdf(fs.readFileSync(path.join(dir, 'out.pdf')), c.expect)
}

async function runTs(c, dir) {
  fs.writeFileSync(path.join(dir, 'run.mjs'), "import { writeTo } from './out/usage.js'\nawait writeTo('out.pdf')\n")
  await node(['run.mjs'], dir)
  const sizes = [await checkPdf(fs.readFileSync(path.join(dir, 'out.pdf')), 'Hello from a TypeScript consumer')]
  if (c.cjs) {
    fs.writeFileSync(path.join(dir, 'run.cjs'), "require('node:fs').writeFileSync('out-cjs.pdf', require('./out/usage-cjs.cjs').bytes)\n")
    await node(['run.cjs'], dir)
    sizes.push(`.cts ${await checkPdf(fs.readFileSync(path.join(dir, 'out-cjs.pdf')), 'Hello from a .cts consumer')}`)
  }
  return sizes.join(', ')
}

async function runBundlerPage(c, dir) {
  const server = await serveStatic(path.resolve(dir, c.serve))
  try {
    return await checkPage(server.url, c.expect)
  } finally {
    await server.close()
  }
}

async function runProbe(dir) {
  const files = listFiles(path.join(dir, 'dist-treeshake'))
  if (files.length !== 1) throw new Error(`expected one probe bundle, got ${files.length}`)
  const { stdout } = await node([files[0]], dir)
  if (!/^%PDF- \d+$/m.test(stdout)) throw new Error(`probe bundle printed ${JSON.stringify(stdout.trim())} in Node`)
}

async function runNext(dir) {
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const nextBin = path.join(dir, 'node_modules', 'next', 'dist', 'bin', 'next')
  const child = spawn(process.execPath, [nextBin, 'start', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: dir, env: childEnv({ NEXT_TELEMETRY_DISABLED: '1' }), windowsHide: true, detached: !isWin,
  })
  live.add(child)
  let log = ''
  child.stdout.on('data', (d) => { log += d })
  child.stderr.on('data', (d) => { log += d })
  try {
    let res
    for (const until = Date.now() + 60_000; ;) {
      if (child.exitCode !== null) throw new Error(`next start exited ${child.exitCode}\n${tail(log)}`)
      try {
        res = await fetch(`${base}/api/pdf`, { signal: globalThis.AbortSignal.timeout(15_000) })
        break
      } catch (e) {
        if (Date.now() > until) throw new Error(`next start not reachable: ${e.message}\n${tail(log)}`, { cause: e })
        await new Promise((r) => setTimeout(r, 300))
      }
    }
    if (res.status !== 200) throw new Error(`GET /api/pdf: HTTP ${res.status}\n${tail(await res.text(), 10)}`)
    if (!/^application\/pdf/.test(res.headers.get('content-type') ?? '')) throw new Error(`GET /api/pdf: content-type ${res.headers.get('content-type')}`)
    const api = await checkPdf(new Uint8Array(await res.arrayBuffer()), 'Hello from a Next.js route handler')
    const page = await checkPage(`${base}/`, 'Hello from a Next.js client component')
    return `api ${api}, page ${page}`
  } catch (e) {
    if (log && !e.message.includes(tail(log, 1))) e.message += `\nnext start log:\n${tail(log, 15)}`
    throw e
  } finally {
    await killTree(child)
    live.delete(child)
  }
}

// One consumer: copy the template, install, then the kind's build/runtime/tree-shake steps.
async function runConsumer(c, ctx) {
  const row = { name: c.name, install: '-', build: 'n/a', runtime: 'n/a', treeshake: 'n/a', time: '', errors: [], notes: [] }
  c.notes = row.notes
  const t0 = performance.now()
  const step = async (col, fn) => {
    const t = performance.now()
    try {
      row[col] = (await fn()) ?? 'ok'
      if (row[col] !== 'ok' && !row[col].startsWith('ok')) row[col] = `ok ${row[col]}`
      return true
    } catch (e) {
      row[col] = 'FAIL'
      row.errors.push(`${col}: ${e.message}`)
      return false
    } finally {
      console.log(`[${c.name}] ${col}: ${row[col]} (${secs(performance.now() - t)})`)
    }
  }
  const skip = (...cols) => { for (const col of cols) row[col] = 'skip' }

  const dir = path.join(ctx.tmp, c.name)
  copyTemplate(path.join(templates, c.name), dir)
  for (const f of SHARED[c.kind]) fs.copyFileSync(path.join(templates, '_shared', f), path.join(dir, f.replace(/\.tpl$/, '')))
  const pkgFile = path.join(dir, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'))
  pkg.dependencies = { ...pkg.dependencies, 'jspdf-lite': `file:${ctx.tarball.replaceAll('\\', '/')}` }
  fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`)

  const installed = await step('install', async () => {
    await npm(['install', '--ignore-scripts', '--no-audit', '--no-fund'], dir)
    const n = checkTree(dir, ctx.version)
    return `${n} pkg${n === 1 ? '' : 's'}`
  })
  if (!installed) {
    skip('build', 'runtime', 'treeshake')
  } else if (c.kind === 'node') {
    await step('runtime', () => runNode(c, dir))
  } else if (c.kind === 'ts') {
    const typed = await step('build', async () => { await node([tsc, '-p', 'tsconfig.json'], dir); return c.run ? 'tsc+emit' : 'tsc' })
    if (c.run) {
      if (typed) await step('runtime', () => runTs(c, dir))
      else skip('runtime')
    }
  } else if (c.kind === 'bundler') {
    const built = await step('build', async () => {
      await node(['build.mjs'], dir)
      return `app ${kb(listFiles(path.join(dir, 'dist')).reduce((n, f) => n + fs.statSync(f).size, 0))}`
    })
    if (built) {
      await step('runtime', () => runBundlerPage(c, dir))
      await step('treeshake', async () => {
        const size = checkTreeShake(listFiles(path.join(dir, 'dist-treeshake')), listFiles(path.join(dir, 'dist')))
        await runProbe(dir)
        return size
      })
    } else skip('runtime', 'treeshake')
  } else if (c.kind === 'next') {
    const nextBin = path.join(dir, 'node_modules', 'next', 'dist', 'bin', 'next')
    const built = await step('build', async () => {
      await node([nextBin, 'build'], dir, { env: { NEXT_TELEMETRY_DISABLED: '1' } })
      return 'next build'
    })
    if (built) {
      await step('runtime', () => runNext(dir))
      // Client chunks (main entry + /browser only) vs server chunks (route handler imports /compress).
      await step('treeshake', () => {
        const client = listFiles(path.join(dir, '.next', 'static'))
        if (!readAll(client).includes('Hello from a Next.js client component')) throw new Error('client chunks do not contain the client component')
        return `client ${checkTreeShake(client, listFiles(path.join(dir, '.next', 'server')), { browserHelpers: true })}`
      })
    } else skip('runtime', 'treeshake')
  }
  row.time = secs(performance.now() - t0)
  return row
}

// --------------------------------------------------------------------------------------------- main

function printTable(rows) {
  const widths = COLUMNS.map(([k, h]) => Math.max(h.length, ...rows.map((r) => String(r[k]).length)))
  const line = (cells) => `| ${cells.map((c, i) => String(c).padEnd(widths[i])).join(' | ')} |`
  console.log(line(COLUMNS.map(([, h]) => h)))
  console.log(`|${widths.map((w) => '-'.repeat(w + 2)).join('|')}|`)
  for (const r of rows) console.log(line(COLUMNS.map(([k]) => r[k])))
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const started = performance.now()
  if (!fs.existsSync(path.join(dist, 'package.json'))) throw new Error('dist-lib/ is missing: run `npm run build:lib` first')
  const version = JSON.parse(fs.readFileSync(path.join(dist, 'package.json'), 'utf8')).version
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'jspdf-lite-consumers-'))
  npmCache = opts.cache ? path.join(root, '.compare', 'npm-cache') : path.join(tmp, '.npm-cache')

  let cleaned = false
  const cleanup = async () => {
    if (cleaned) return
    cleaned = true
    await Promise.all([...live].map(killTree))
    if (browserPromise) await (await browserPromise.catch(() => null))?.close()
    if (opts.keep) console.log(`kept ${tmp}`)
    else fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
  }
  process.once('SIGINT', () => { void cleanup().finally(() => process.exit(130)) })

  try {
    const packed = JSON.parse((await npm(['pack', '--json', '--pack-destination', tmp], dist)).stdout)
    const tarball = path.join(tmp, packed[0].filename)
    console.log(`packed ${packed[0].filename} (${packed[0].entryCount} files, ${kb(packed[0].size)}); npm cache: ${opts.cache ? path.relative(root, npmCache) : 'throwaway'}`)

    const selected = CONSUMERS.filter((c) => !opts.only || opts.only.includes(c.name))
    // Slowest first so the pool finishes sooner; the table keeps the canonical order.
    const order = [...selected].sort((a, b) => ['next', 'bundler', 'ts', 'node'].indexOf(a.kind) - ['next', 'bundler', 'ts', 'node'].indexOf(b.kind))
    const rows = new Map()
    let next = 0
    await Promise.all(Array.from({ length: Math.min(opts.jobs, order.length) }, async () => {
      while (next < order.length) {
        const c = order[next++]
        rows.set(c.name, await runConsumer(c, { tmp, tarball, version }))
      }
    }))

    const ordered = selected.map((c) => rows.get(c.name))
    console.log('')
    printTable(ordered)
    for (const r of ordered) {
      for (const e of r.errors) console.log(`\n✗ ${r.name} ${e}`)
      for (const n of r.notes) console.log(`\nnote ${r.name}: ${n}`)
    }
    const failed = ordered.filter((r) => r.errors.length)
    console.log(`\nconsumer-smoke: ${failed.length ? `FAILED (${failed.map((r) => r.name).join(', ')})` : 'OK'}, ${ordered.length} consumer(s) in ${secs(performance.now() - started)}`)
    if (failed.length) process.exitCode = 1
  } finally {
    await cleanup()
  }
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
