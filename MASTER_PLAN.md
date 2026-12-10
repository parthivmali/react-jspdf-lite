# Master plan: lightweight replacement for `jspdf` + `jspdf-autotable`

Status: **Gate A answered 2026-11-30**. Evidence: [docs/RESEARCH.md](docs/RESEARCH.md).

## 0. Gate A decisions (2026-11-30)

| Question | Decision |
|---|---|
| Name | Brand **jspdf-lite**, npm package **`jspdf-lite`**. `jspdf-lite` is an npm security placeholder; the npm org `jspdf-lite` must be created before publishing. |
| API style | **New tree-shakeable API + `jspdf-lite/compat`** (jsPDF-shaped class + `autoTable`) |
| Scope | **Every jsPDF + AutoTable feature in v1.0**, nothing deferred: AcroForms, encryption, SVG, GIF/BMP/WebP, Arabic/Hebrew RTL, `html()`, `context2d`, `addJS`, legacy `cell()`/`table()`. Each heavy feature lives in its own subpath or lazy chunk, so it costs nothing unless imported. |
| Out of scope | Only editing/merging *existing* PDFs (jsPDF doesn't do this either) |
| Other defaults (§8) | Applied: MIT, ESM only, Node ≥ 20.19, no source maps in the tarball |
| Process (2026-11-30, user) | Follow the updated `PACKAGE_RECREATION.md`: every issue tracked in a per-issue ledger, 100% coverage plus mutation score ≥ 90%, non-regression locks, deterministic output, tests import by package name |
| "All jsPDF functionality" (2026-11-30, user) | Verified by a machine-extracted inventory of **933 API items** (types + live instance). Each is mapped to a milestone in `docs/API_COVERAGE.md`; `api:coverage --release` fails until all are delivered |

## 1. Goal and differentiators

A zero-dependency, tree-shakeable PDF writer with an AutoTable-compatible table engine. These are the targets the plan commits to:

| Metric | jspdf + autotable (measured) | Target |
|---|---|---|
| Runtime deps / installed packages | 3 (+4 optional) / 25 | **0 / 1** |
| Install size | ~48 MB | **< 400 KB** unpacked |
| "Hello" text PDF, gzip | 133.2 KB | **≤ 8 KB** |
| Text + table, gzip | 142.6 KB | **≤ 18 KB** |
| Text + table + PNG/JPEG, gzip | 142.6 KB | **≤ 22 KB** |
| `jspdf-lite/compat` (jsPDF class + `autoTable`; `html()`/`addSvgAsImage` lazy-loaded), gzip | 142.6 KB eager + 111.4 KB lazy | **≤ 35 KB** eager |
| `jspdf-lite/compat/full` (adds forms, encryption, context2d, RTL, all images), gzip | 142.6 KB eager + 111.4 KB lazy | **≤ 60 KB** eager |
| `html()` module (lazy), gzip | 111.4 KB (html2canvas + dompurify + canvg) | **≤ 25 KB** |
| Speed: 10k-row table to bytes | baseline to measure in M1 | **≥ 2× faster**, ≤ ½ peak memory |
| Known advisory classes (§8 of research) | 15 advisories | **`RT-SEC-*` test per class** |

These budgets will be checked against real measurements in M1 (lesson §21.2: measure budgets from the first milestone and don't rebase them later).

## 2. Architecture

```
platform/{browser,node}  save/download helpers (Blob + <a download>, node:fs)    ← only place for DOM / node:*
codec/                   deflate (sync, in-house), inflate (PNG alpha/interlace), CRC-32, hex/ASCII85
pdf/                     object writer, xref, string/name escaping, content-stream builder, limits
core/                    Document, Page, state (color, line, font, transforms), units, page sizes
text/                    Standard-14 AFM metrics (compact, WinAnsi), measure, wrap (splitTextToSize), align
features/                image-jpeg · image-png · fonts-ttf (subset, Identity-H, ToUnicode) · links/outline ·
                         metadata · total-pages · gstate (opacity) · annotations · forms · encrypt · svg …
table/                   AutoTable engine: parse → layout (widths, spans) → paginate → draw, hooks
compat/                  jsPDF-shaped class + autoTable(doc, opts) + doc.lastAutoTable, built on the above
entries/                 one file per subpath export
```

Key decisions (each traces to a research finding):

1. **Feature registry, with no `jsPDF.API` side effects.** Features register themselves the first time they're used, so `import { text }` never pulls in the PNG decoder or the font subsetter. Fixes jsPDF #839.
2. **Synchronous output, like jsPDF.** `CompressionStream` is async, and jsPDF's `output()`/`save()` are sync, so we ship a small in-house deflate. Deflate is optional per document (`compress: true`), matching jsPDF.
3. **PNG pass-through.** Opaque, non-interlaced PNGs embed their IDAT bytes directly as `FlateDecode` + `Predictor 15`, with no decode or re-encode. Inflate only runs for alpha (SMask) or interlaced files. Fixes the speed and quality complaints in #762/#862/#3477, and keeps the PNG path small.
4. **JPEG pass-through** (`DCTDecode`), with the header parsed for size and colour space only.
5. **Chunked output.** Bytes go into a `Uint8Array[]` sink, never one giant string. Fixes #1724 (`Invalid string length`) and #901.
6. **Custom fonts take a `Uint8Array` TTF, with no VFS or base64 module step.** The font is subset to the used glyphs, embedded as Identity-H with ToUnicode so text can be copied out. Lives in the `/fonts` subpath. Fixes #12/#2968.
7. **The table engine is separate from the document.** No shared cursor, and it returns `{ finalY, pageCount, … }` (`doc.lastAutoTable` is set in compat only). Spans are laid out on a grid before pagination, so rowSpan/colSpan split cleanly across pages. Long words with no spaces get broken by character. Fixes AutoTable #809/#480/#687/#1018/#690.
8. **Every string that reaches a PDF object goes through one escaper** (literal strings, names, hex), and colours/numbers are validated as finite numbers. Image decoders get dimension and byte limits. Covers the whole injection/DoS advisory class.
9. **Typed errors:** `PdfError` with a `code` (`E_IMAGE_FORMAT`, `E_LIMIT`, `E_FONT`, …).

## 3. Feature scope (draft; confirm at Q3)

| Feature | jspdf/autotable | Pri | Module | Est. gz cost |
|---|---|---|---|---|
| Pages: sizes (A0–A10, B, letter, legal, custom), orientation, units (pt/mm/cm/in/px), add/insert/move/delete/setPage | ✅ | P0 | core | in 8 KB |
| Text: Standard-14 fonts, size/style/color, align left/center/right/justify, maxWidth, angle, charSpace, lineHeightFactor, multi-line | ✅ | P0 | core | in 8 KB |
| `splitTextToSize`, `getTextWidth`, `getTextDimensions` | ✅ | P0 | core | — |
| Shapes: line, lines, rect, roundedRect, circle, ellipse, triangle, paths (moveTo/lineTo/curveTo/close), fill/stroke styles, dash, cap, join, width | ✅ | P0 | core | — |
| Output: `Uint8Array`, `ArrayBuffer`, Blob, data URI, blob URL, `save(filename)` | ✅ | P0 | core + platform | — |
| Compression (Flate) | ✅ | P0 | `/compress` (auto-registered with `compress: true`) | ~2 KB |
| **Tables (AutoTable parity)**: head/body/foot, columns+dataKey, themes, all style options, column styles, alternate rows, rowSpan/colSpan, overflow modes, page breaks, showHead/showFoot, margins, horizontal page break, all 5 hooks, `finalY` | ✅ | P0 | `/table` | ~8 KB |
| Images: JPEG, PNG (incl. alpha), from `Uint8Array`/ArrayBuffer/data URL; rotation, compression alias | ✅ | P0 | `/image` | ~4 KB |
| Total-pages placeholder (`putTotalPages`), page numbers in hooks | ✅ | P0 | core | — |
| Document properties + language, creation date, file ID | ✅ | P1 | core | — |
| Links (`link`, `textWithLink`), internal page links, outline/bookmarks | ✅ | P1 | `/links` | ~1.5 KB |
| Custom TTF fonts + Unicode text (subset, Identity-H, ToUnicode) | ✅ | P1 | `/fonts` | ~8 KB (lazy) |
| Graphics state: opacity (GState), transforms (rotate/scale/translate, `setCurrentTransformationMatrix`), save/restore, clip | ✅ | P1 | core / `/gstate` | ~1 KB |
| Table from HTML `<table>` element (`html:` option) | ✅ | P1 | `/table/html` | ~1.5 KB |
| `compat`: `new jsPDF(opts)` + chainable methods + `autoTable(doc, opts)` + `doc.lastAutoTable` + `applyPlugin` | — | P1 | `/compat` | ≤ 35 KB total |
| Viewer preferences, `setDisplayMode`, `autoPrint` | ✅ | P2 | `/viewer` | < 1 KB |
| Annotations (text, FreeText), XMP metadata | ✅ | P2 | `/annotations`, `/metadata` | ~1 KB |
| Patterns / shadings (gradients), form XObjects | ✅ | P2 | `/patterns` | ~2 KB |
| GIF / BMP / WebP images | ✅ | P1 | `/image-extra` (WebP via the platform decoder in browsers; lossless WebP in-house) | ~3 KB (lazy) |
| AcroForms (text field, password, checkbox, radio, combo, list, push button, appearance streams) | ✅ | P1 | `/forms` | ~5 KB |
| Encryption (RC4 40/128-bit, user/owner password, permissions; in-house MD5 + RC4) | ✅ | P1 | `/encrypt` | ~3 KB (lazy) |
| SVG to **vector** paths/text (`addSvgAsImage`), no canvg | ✅ via canvg (raster) | P1 | `/svg` | ~8 KB (lazy) |
| Arabic shaping + BiDi reordering (UAX #9 subset) for RTL text and tables | 🟡 | P1 | `/rtl` | ~6 KB (lazy) |
| `context2d`: CanvasRenderingContext2D-shaped API emitting PDF vector ops (paths, fill/stroke, text, drawImage, transforms, gradients, clip) | ✅ | P1 | `/context2d` | ~6 KB |
| `html()`: **vector** DOM to PDF, with no html2canvas. Renders in a sandboxed `iframe` (no `allow-scripts`) and walks the layout with `getComputedStyle`/`getBoundingClientRect`: text, backgrounds, borders, radius, images, links, page breaks (`pagebreak` modes), margins, `autoPaging`, callback. Selectable text, small output. | ✅ (raster) | P1 | `/html` (browser only, lazy) | ≤ 25 KB |
| `addJS` (document-level JavaScript), with the input escaped as one PDF string object | ✅ | P2 | `/js` | < 1 KB |
| Legacy `cell()` / `table()` / `setTableHeaderRow` | ✅ | P2 | `/compat` only (implemented on `/table`) | — |
| VFS font API (`addFileToVFS`/`addFont`/`getFontList`) | ✅ | P1 | `/compat` (maps to `/fonts`) | — |
| Edit/merge existing PDFs | ❌ | **Out** | — | Not a jsPDF feature |

All rows ship in **v1.0**. "Pri" now only orders the milestones below.

## 4. Known issues → regression tests (`RT-`)

| ID | Class (research §) | Our solution |
|---|---|---|
| RT-SIZE-TREESHAKE | No tree-shaking (7.1) | Bundle `import { text }`; assert PNG/table/font markers are absent |
| RT-INTEROP-ESM | default-export / dynamic require / SSR `window` (7.1) | Named ESM exports only; no globals touched at import; Next.js server + Vite + webpack smoke |
| RT-TEXT-WRAP-NOSPACE | Long words with no spaces overflow (7.1 #3644, 7.2 #687) | Character-level break fallback |
| RT-TEXT-ALIGN | Right/center alignment drift (7.1 #2011) | Width from AFM metrics including charSpace; golden coordinates |
| RT-TEXT-UNICODE | Unicode lost / garbled (7.1 #12, #1719) | Standard fonts: WinAnsi mapping plus a typed error for unmappable chars (or `?` with `onWarning`). TTF: Identity-H + ToUnicode, verified by text extraction |
| RT-IMG-PNG-ALPHA / -INTERLACE / -16BIT / -PALETTE | PNG corruption/quality (7.1 #3477) | Pass-through + SMask; fixtures for every PNG colour type and bit depth |
| RT-IMG-JPEG-CMYK | Large/odd JPEG (#3318) | Header parse incl. CMYK `Decode` inversion |
| RT-LARGE-DOC | Invalid string length / OOM (7.1 #1724, #901) | Chunked sink; 1,000-page / 200-image test with bounded RSS |
| RT-TABLE-SPAN-PAGEBREAK | Spans across pages (7.2 #809, #480) | Grid layout before pagination; golden tests |
| RT-TABLE-COLSPAN-MINWIDTH | minCellWidth with colSpan (#686) | Span-aware width distribution |
| RT-TABLE-WIDTH-OVERFLOW | Long text breaks layout (#1018) | Width solver caps at the available width, then wraps |
| RT-TABLE-STARTY-PAGEBREAK | startY/margins on later pages (#690, #1051) | Per-page margin model; no shared cursor |
| RT-TABLE-BORDERS | Borders overlap neighbours (#1091) | Draw fills first, then borders per side |
| RT-TABLE-TYPES | `jsPDFDocument = any`, `lastAutoTable` untyped (#848) | Fully typed doc + result |
| RT-TABLE-LARGE | 50k–100k rows block the UI (#1017, #1112) | Linear layout; 100k-row benchmark; optional async/yielding variant |
| RT-SEC-STRING-INJECT | Object injection via annotation color / options (GHSA-7x6v, -wfv2) | Single escaper; colours parsed to numbers; option allow-lists |
| RT-SEC-XMP | XMP injection (GHSA-vm32) | XML-escape metadata |
| RT-SEC-FORMS-JS | AcroForm JS injection (GHSA-p5xg, -pqxr) | Names/states escaped; no JS actions |
| RT-SEC-IMG-DIMS | GIF/BMP dimension DoS (GHSA-67pg, -95fx) | Dimension and pixel-count limits before allocation |
| RT-SEC-PNG-LOOP | Corrupt PNG infinite loop (GHSA-8mvj) | Bounded chunk parser; fuzz corpus |
| RT-SEC-REDOS | Data-URL ReDoS (GHSA-w532, -57f3) | No regex on data URLs; linear parser |
| RT-SEC-STATE | Shared module state between requests (GHSA-cjw8) | No module-level mutable state; concurrency test |
| RT-SEC-LFI | Path traversal in the Node build (GHSA-f8cm) | Library never reads files; user passes bytes |
| RT-SEC-OUTPUT-HTML | HTML injection via `output()` window options (GHSA-wfv2) | No `document.write`; `bloburl` returns a URL and the app opens it |
| RT-SEC-HTML | XSS via `html()` (GHSA-vh59, -3q6f) | Sandboxed iframe without scripts; inert `DOMParser`; no regex filtering |
| RT-SEC-JS | Object injection via `addJS` (GHSA-9vjf) | Script stored as one escaped string object; fuzz with `)`, `\`, `>>`, `endobj` |
| RT-SEC-ENCRYPT | Wrong key derivation silently produces unreadable files | Test vectors from the PDF spec; qpdf decrypts the output |
| RT-HTML-PAGEBREAK | html() paging cuts through text (jsPDF #2615, #3428) | Break only between line boxes / at `pagebreak` rules |
| RT-RTL-ARABIC | Arabic justify/RTL wrong (jsPDF #1660, AutoTable #833) | Shaping + BiDi before measuring; golden renders |

## 5. Roadmap

| Milestone | Content | Exit check |
|---|---|---|
| **M1: foundation** ✅ 2026-11-30 (see [docs/STATUS.md](docs/STATUS.md)) | Repo, tsconfig/eslint (§9.4–9.5), Vitest + coverage thresholds, size gate, pack check, CI workflow, compare scripts (jspdf baseline: size, speed, memory), core writer, Standard-14 text, shapes, output, deflate | "Hello" ≤ 8 KB; PDFs pass `qpdf --check`; coverage ≥ 95% |
| **M2: table + images** | `/table` with full AutoTable option parity and hooks, `/image` JPEG+PNG, total pages | 🛑 **Gate B:** compare against jspdf+autotable on size/speed/memory and on visual output (render pages with pdf.js and pixel-diff against golden PNGs) |
| **M3: fonts + compat** | `/fonts` TTF subset, links/outline, properties, gstate/transforms, `/compat` + migration guide, differential tests vs jspdf | Your app runs on `/compat` by changing only imports |
| **M4: document features** | viewer prefs, annotations, XMP, patterns/shadings, form XObjects, table `html:`, `addJS`, legacy `cell()`/`table()` | Budgets met |
| **M5: heavy modules** | GIF/BMP/WebP, AcroForms, encryption, SVG (vector), RTL, `context2d` | Each behind its own subpath + lazy chunk; qpdf + pdf.js checks |
| **M6: `html()`** | Sandboxed-iframe DOM walker → vector PDF, pagination, `compat` `doc.html()` | Visual diff vs browser screenshots of the same HTML; XSS fuzz (`RT-SEC-HTML`) |
| **M7: verify + docs** | Full §19 checklist, README, API/MIGRATION/ARCHITECTURE/SECURITY docs, final report → **v1.0** | 🛑 Gate C |

## 6. Validation of PDF output

jsPDF's equivalent of "Excel opens it without repair" is "every viewer opens it". The plan:

- **Structure:** `qpdf --check` on every golden file. veraPDF is optional, for PDF/A later.
- **Rendering:** pdf.js (dev dependency, installed on demand) renders each golden file to PNG, and the test pixel-diffs it against a committed baseline.
- **Text extraction:** pdf.js `getTextContent` must return the input text, which proves ToUnicode is right.
- **Real viewers (manual checklist per release):** Chrome, Firefox, Edge, Adobe Acrobat Reader, macOS Preview, and printing to paper.

## 7. Risks

| Risk | Mitigation |
|---|---|
| A ≤ 8 KB core is tight once Standard-14 metrics are included (~14 fonts × 224 widths) | Store metrics compactly (delta-encoded, decoded on first use); Times/Courier metrics are loaded only when used |
| AutoTable parity is large (100+ options) and visual fidelity matters to your existing PDFs | Differential visual tests against jspdf-autotable output for the same options |
| TTF subsetting edge cases (composite glyphs, CFF/OTF) | v1 supports TrueType outlines (glyf); CFF-based OTF gets a typed error until a later version |
| A sync deflate is slower than native zlib | Fast level by default; optional async `toBytesAsync()` that uses `CompressionStream` / `node:zlib` |
| Full scope in one v1.0 is large (Tier L; excel-forge lesson §21.2) | Milestones ship in order; size budgets per subpath from M1; no feature is merged without its size scenario + `RT-` test |
| `html()` fidelity: a vector DOM walker won't match html2canvas pixel for pixel (e.g. CSS transforms, filters, shadows, `<canvas>`, cross-origin images) | Supported-CSS list documented; unsupported elements rasterized through `<canvas>` when same-origin, otherwise skipped with an `onWarning` |
| `html()` security: rendering untrusted HTML | Never touches the live document; iframe `sandbox` without `allow-scripts`; string input parsed with `DOMParser` (inert); `RT-SEC-HTML` fuzz |
| Encryption: RC4/MD5 are weak by today's standard (jsPDF parity) | Documented as access control, not confidentiality; AES-256 noted as a later enhancement |

## 8. Defaults applied unless you object

- License **MIT**. ESM only, Node **≥ 20.19** (`require(esm)` works for CJS callers).
- Targets: evergreen browsers (Chrome/Edge 103+, Firefox 113+, Safari 16.4+), Node, Deno, Bun, Web Workers.
- **No source maps** in the tarball (they were 87% of jspdf's install size).
- Semver; `@deprecated` for one minor before removal.
- The original and competitor packages are installed on demand (`compare:deps`), never as permanent devDependencies.
- No commit, push or publish without your explicit request.
