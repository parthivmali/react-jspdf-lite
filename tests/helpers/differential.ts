// Helpers for the differential tests: run the same scenario through real jsPDF 4.2.1 (installed on
// demand by `npm run compare:deps`) and through `jspdf-lite/compat`, then compare what a viewer
// would show: page count and sizes, extracted text items, and rendered pixels (pdf.js + @napi-rs/canvas).
import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import { jsPDF } from 'jspdf-lite/compat'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
/** Where `npm run compare:deps` installs the Node build of jsPDF. */
export const JSPDF_PATH = path.join(ROOT, '.compare', 'node_modules', 'jspdf', 'dist', 'jspdf.node.min.js')
/** True when real jsPDF is installed, so differential tests can run. */
export const JSPDF_INSTALLED = existsSync(JSPDF_PATH)
/** Why the differential tests are skipped when jsPDF is missing. */
export const SKIP_REASON = `real jsPDF 4.2.1 is not installed at ${JSPDF_PATH}: run \`npm run compare:deps\` to enable the differential tests`

/** Constructor arguments shared by both implementations. */
export type CtorArgs = readonly unknown[]
type Ctor = new (...args: unknown[]) => jsPDF

let real: Promise<Ctor> | undefined
/** Loads the Node build of real jsPDF by absolute file URL (it is not a dependency of this package). */
export function loadRealJsPdf(): Promise<Ctor> {
  real ??= import(/* @vite-ignore */ pathToFileURL(JSPDF_PATH).href).then((m: { jsPDF: Ctor }) => m.jsPDF)
  return real
}

/** A scenario draws on a document and may return measurements to compare (widths, splits, getters). */
export type Scenario = (doc: jsPDF) => unknown

/** The outcome of running a scenario through one implementation. */
export interface Run {
  bytes: Uint8Array
  result: unknown
}

/** Runs `scenario` on a fresh document made by `ctor` with `args`. */
export function run(ctor: Ctor, args: CtorArgs, scenario: Scenario): Run {
  const doc = new ctor(...args)
  const result = scenario(doc)
  return { bytes: new Uint8Array(doc.output('arraybuffer')), result }
}

/** One text item as pdf.js reports it. */
export interface TextItem {
  str: string
  x: number
  y: number
}

/** The page facts compared between implementations. */
export interface PageFacts {
  width: number
  height: number
  items: TextItem[]
}

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')
let pdfjs: Promise<PdfJs> | undefined
const FONT_DIR = pathToFileURL(path.join(ROOT, 'node_modules', 'pdfjs-dist', 'standard_fonts') + path.sep).href

async function open(bytes: Uint8Array): ReturnType<PdfJs['getDocument']>['promise'] {
  pdfjs ??= import('pdfjs-dist/legacy/build/pdf.mjs')
  const lib = await pdfjs
  return lib.getDocument({ data: bytes.slice(), standardFontDataUrl: FONT_DIR, useSystemFonts: false, verbosity: 0 }).promise
}

/** Page sizes (points) and text items (string, position) of every page, from pdf.js. */
export async function extract(bytes: Uint8Array): Promise<PageFacts[]> {
  const pdf = await open(bytes)
  const out: PageFacts[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const items = tc.items.flatMap((it) => ('str' in it && it.str !== '' ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number }] : []))
    out.push({ width: vp.width, height: vp.height, items })
  }
  await pdf.loadingTask.destroy()
  return out
}

/** A rendered page: RGBA pixels at 1 pixel per point. */
export interface Raster {
  width: number
  height: number
  data: Uint8ClampedArray
}

/** Renders every page at scale 1 onto a white background. */
export async function render(bytes: Uint8Array): Promise<Raster[]> {
  const pdf = await open(bytes)
  const out: Raster[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const vp = page.getViewport({ scale: 1 })
    const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx as never, canvas: canvas as never, viewport: vp }).promise
    out.push({ width: canvas.width, height: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data })
  }
  await pdf.loadingTask.destroy()
  return out
}

/** Result of a pixel comparison. */
export interface PixelDiff {
  /** Pixels whose largest channel difference exceeds `channelTolerance`. */
  differing: number
  total: number
  /** `differing / total × 100`. */
  percent: number
}

/** Compares two rasters pixel by pixel; a pixel differs when any channel differs by more than the tolerance. */
export function pixelDiff(a: Raster, b: Raster, channelTolerance = 24): PixelDiff {
  if (a.width !== b.width || a.height !== b.height) return { differing: a.width * a.height, total: a.width * a.height, percent: 100 }
  let differing = 0
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.max(
      Math.abs((a.data[i] as number) - (b.data[i] as number)),
      Math.abs((a.data[i + 1] as number) - (b.data[i + 1] as number)),
      Math.abs((a.data[i + 2] as number) - (b.data[i + 2] as number)),
    )
    if (d > channelTolerance) differing++
  }
  const total = a.width * a.height
  return { differing, total, percent: (differing / total) * 100 }
}

/** Counts non-white pixels, to prove a scenario actually draws something. */
export function inkPixels(r: Raster): number {
  let n = 0
  for (let i = 0; i < r.data.length; i += 4) if ((r.data[i] as number) < 250 || (r.data[i + 1] as number) < 250 || (r.data[i + 2] as number) < 250) n++
  return n
}

/** Everything the comparison found for one scenario. */
export interface Comparison {
  pagesJs: number
  pagesCompat: number
  sizeMismatches: string[]
  textMismatches: string[]
  pixels: PixelDiff[]
  maxPixelPercent: number
  ink: number
  resultsEqual: boolean
  resultJs: unknown
  resultCompat: unknown
}

const near = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol

/** Tolerances of a comparison. */
export interface Tolerances {
  /** Allowed difference of text x positions in points (y is always 0.05). Default 0.05. */
  text?: number
  /** Allowed relative difference of returned numbers (e.g. widths). Default 0 (exact up to rounding noise). */
  relative?: number
}

/** Deep equality for scenario results; numbers match within `abs + relative × |a|`. */
export function sameResult(a: unknown, b: unknown, relative = 0, abs = 1e-9): boolean {
  if (typeof a === 'number' && typeof b === 'number') return near(a, b, abs + relative * Math.abs(a))
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameResult(v, b[i], relative, abs))
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a)
    const kb = Object.keys(b)
    return ka.length === kb.length && ka.every((k) => sameResult((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], relative, abs))
  }
  return Object.is(a, b)
}

/** Joins the items that share a baseline into one item per line (whitespace removed), for justified or letter-spaced text that pdf.js splits differently. */
export function mergeLines(items: readonly TextItem[]): TextItem[] {
  const lines: TextItem[] = []
  for (const it of items) {
    if (it.str.trim() === '') continue
    const last = lines.find((l) => Math.abs(l.y - it.y) < 0.05)
    if (last) {
      last.str += it.str.replace(/\s+/g, '')
      last.x = Math.min(last.x, it.x)
    } else lines.push({ str: it.str.replace(/\s+/g, ''), x: it.x, y: it.y })
  }
  return lines
}

/** Runs the scenario through both implementations and compares sizes, text, pixels and returned values. */
export async function compare(args: CtorArgs, scenario: Scenario, tol: Tolerances = {}): Promise<Comparison> {
  const textTolerance = tol.text ?? 0.05
  const js = run(await loadRealJsPdf(), args, scenario)
  const compat = run(jsPDF as unknown as Ctor, args, scenario)
  const [fa, fb] = [await extract(js.bytes), await extract(compat.bytes)]
  const sizeMismatches: string[] = []
  const textMismatches: string[] = []
  fa.forEach((pa, i) => {
    const pb = fb[i]
    if (!pb) return
    if (!near(pa.width, pb.width, 0.05) || !near(pa.height, pb.height, 0.05)) sizeMismatches.push(`page ${i + 1}: ${pa.width}x${pa.height} vs ${pb.width}x${pb.height}`)
    const sameShape = pa.items.length === pb.items.length && pa.items.every((t, j) => t.str === (pb.items[j] as TextItem).str)
    const [ia, ib] = sameShape ? [pa.items, pb.items] : [mergeLines(pa.items), mergeLines(pb.items)]
    if (ia.length !== ib.length) textMismatches.push(`page ${i + 1}: ${ia.length} items vs ${ib.length}: ${JSON.stringify(ia.map((t) => t.str))} vs ${JSON.stringify(ib.map((t) => t.str))}`)
    ia.forEach((ta, j) => {
      const tb = ib[j]
      if (!tb) return
      if (ta.str !== tb.str || !near(ta.x, tb.x, textTolerance) || !near(ta.y, tb.y, 0.05)) {
        textMismatches.push(`page ${i + 1} item ${j}: ${JSON.stringify(ta)} vs ${JSON.stringify(tb)}`)
      }
    })
  })
  const [ra, rb] = [await render(js.bytes), await render(compat.bytes)]
  const pixels = ra.map((r, i) => (rb[i] ? pixelDiff(r, rb[i]) : { differing: r.width * r.height, total: r.width * r.height, percent: 100 }))
  return {
    pagesJs: fa.length,
    pagesCompat: fb.length,
    sizeMismatches,
    textMismatches,
    pixels,
    maxPixelPercent: pixels.reduce((m, p) => Math.max(m, p.percent), 0),
    ink: ra.reduce((n, r) => n + inkPixels(r), 0),
    resultsEqual: sameResult(js.result, compat.result, tol.relative ?? 0),
    resultJs: js.result,
    resultCompat: compat.result,
  }
}
