# Research: replacing `jspdf` + `jspdf-autotable`

Phase 1–2 findings, following `PACKAGE_RECREATION.md`. Measured on **2026-11-30**.

**Environment:** Windows 11 Pro 10.0.26200 · Intel Core i5-13450HX · 24 GB RAM · Node 22.20.0 · npm 10.9.3 · esbuild 0.25.0.

**Tier:** L (platform/format: PDF writer with font, image and table layout engines).
**Package type:** pure library (browser + Node).

---

## 1. npm metadata (from `npm view`, 2026-11-30)

| | `jspdf` | `jspdf-autotable` |
|---|---|---|
| Version used by the user's app | `^4.2.1` | `^5.0.8` |
| Latest | 4.2.1 (modified 2026-03-17) | 5.0.9 (modified 2026-10-15) |
| License | MIT | MIT |
| Weekly downloads (2026-11-23 → 29) | 19,822,798 | 5,629,935 |
| Module formats | ES, UMD, Node CJS builds (min and unmin) | CJS + ESM |
| Types | Hand-written `types/index.d.ts` (1,471 lines) | Generated `dist/index.d.ts`; `jsPDFDocument = any` |
| Runtime deps | `@babel/runtime`, `fflate`, `fast-png` | none (peer: `jspdf ^2 \|\| ^3 \|\| ^4`) |
| Optional deps | `canvg`, `core-js`, `dompurify`, `html2canvas` | — |
| Tarball unpacked | 30,192,058 B, 18 files | 229,336 B, 7 files |
| Repository | github.com/parallax/jsPDF | github.com/simonbengtsson/jsPDF-AutoTable |

## 2. Install footprint (clean `npm install jspdf@4.2.1 jspdf-autotable@5.0.9`)

- **25 packages** installed (npm installs optional dependencies by default).
- Biggest folders: `jspdf` 29.5 MB · `core-js` 6.5 MB · `html2canvas` 4.1 MB · `pako` 1.7 MB · `dompurify` 1.6 MB · `canvg` 1.6 MB · `fflate` 0.8 MB.
- **26 MB of jspdf's 29.5 MB is source maps** (six `.map` files, 2.6–6.9 MB each). jspdf ships six builds of the same code.
- `fast-png` pulls in `pako` even though jspdf already depends on `fflate`, so two deflate implementations get installed.

## 3. Bundle size (browser, esbuild `--bundle --minify --format=esm --splitting --target=es2022`, gzip -9 / Brotli 11)

"Eager" is the entry chunk plus its static imports. "Lazy" covers the dynamic-import chunks (html2canvas, dompurify, canvg).

| Scenario | Library | Eager min / gz / br (KB) | Lazy min / gz / br (KB) |
|---|---|---|---|
| Text only ("Hello") | `jspdf` | 409.2 / **133.2** / 112.8 | 387.0 / 111.4 / 95.3 |
| Text + table | `jspdf` + `jspdf-autotable` | 439.8 / **142.6** / 120.8 | 387.0 / 111.4 / 95.3 |
| Text + PNG + table | `jspdf` + `jspdf-autotable` | 439.8 / **142.6** / 120.8 | 387.0 / 111.4 / 95.3 |
| Text only | `pdf-lib` 1.17.1 | 511.8 / 201.8 / 165.0 | — |
| Text + table (+ default fonts) | `pdfmake` 0.3.15 | 1,688.0 / 769.8 / 575.1 | — |
| Whole API | `@libpdf/core` 0.5.3 | 999.3 / 260.9 / 207.3 | — |
| Whole API | `tinypdf` 0.4.1 | 8.2 / 3.9 / 3.4 | — |

**Finding:** jspdf can't be tree-shaken. A one-line text PDF costs the same 133 KB gzip as using every feature, and adding a PNG image doesn't change the size because the PNG decoder is always included.

## 4. Tarball inspection (jspdf 4.2.1)

- No `eval(` / `new Function` in `dist/jspdf.es.js` (CSP-safe).
- Every plugin is attached to `jsPDF.API` at import time, so importing anything loads the whole surface: AcroForm (TextField, CheckBox, RadioButton, ComboBox, ListBox, PushButton, PasswordField), `context2d` (canvas emulation), `html()` (html2canvas + dompurify), `addSvgAsImage` (canvg), `cell`/`table` (legacy table), Arabic shaping (`processArabic`), BiDi, VFS fonts (`addFileToVFS`/`addFont`), TTF subsetting, encryption (`getEncryptor`), patterns/shadings, GState, form XObjects, JavaScript actions (`addJS`), outline, annotations/links, `viewerPreferences`, `autoPrint`, metadata (XMP), `splitTextToSize`, total-pages placeholder (`putTotalPages`).
- Ships a 61 KB `polyfills.umd.js`.

## 5. AutoTable API surface (5.0.9 `index.d.ts`)

- Exports: `autoTable(doc, options)`, `applyPlugin(jsPDF)`, plus the `Table`, `Row`, `Cell`, `Column` and `HookData` classes.
- Options: `head`/`body`/`foot`/`columns`/`html`, `startY`, `margin`, `pageBreak`, `rowPageBreak`, `tableWidth`, `showHead`/`showFoot`, `theme` (`striped`/`grid`/`plain`), `styles`/`headStyles`/`bodyStyles`/`footStyles`/`alternateRowStyles`/`columnStyles`, `horizontalPageBreak` (+ `Repeat`, `Behaviour`), `tableLineColor`/`tableLineWidth`, `useCss`, `includeHiddenHtml`, hooks `didParseCell`/`willDrawCell`/`didDrawCell`/`willDrawPage`/`didDrawPage`.
- Cell styles: `font`, `fontStyle`, `overflow` (`linebreak`/`ellipsize`/`visible`/`hidden`/fn), `fillColor`, `textColor`, `lineColor`, `lineWidth` (per side), `cellWidth` (`auto`/`wrap`/number), `minCellWidth`, `minCellHeight`, `halign`, `valign`, `fontSize`, `cellPadding`; cells support `rowSpan`/`colSpan`.
- Result: `doc.lastAutoTable.finalY`.

## 6. Alternatives (npm, 2026-11-30)

| Package | Version | Last publish | Runtime deps | Weekly downloads | Notes |
|---|---|---|---|---|---|
| `pdf-lib` | 1.17.1 | 2021-11-06 (no release in 5 years) | 4 | 31,863,101 | Create and edit; no layout or tables |
| `@pdfme/pdf-lib` / `@cantoo/pdf-lib` | 6.2.8 / 2.11.1 | 2026 | 5 | — | Maintained forks of pdf-lib |
| `pdfmake` | 0.3.15 | 2026-11-20 | 5 | 4,880,053 | Declarative layout + tables; 770 KB gz with fonts |
| `pdfkit` | 0.21.0 | 2026-11-20 | 6 | 18,174,816 | Node-first; browser needs polyfills |
| `@react-pdf/renderer` | 4.9.2 | 2026-11-26 | 13 | 9,067,661 | React only |
| `@libpdf/core` | 0.5.3 | 2026-10-16 | 7 | — | Parse + generate; 261 KB gz |
| `tinypdf` | 0.4.1 | 2026-08-13 | 0 | — | 3.9 KB gz, but < 400 LOC: no tables, no custom fonts, minimal images |

**Positioning check:** none of these covers jspdf's drawing API plus AutoTable-style tables with zero dependencies and a small, tree-shakeable bundle. tinypdf is small but missing too much, and the full-featured options cost 133–770 KB gzip. A replacement fills a real gap.

## 7. Issue scan (GitHub issue lists sorted by comments, read 2026-11-30)

Comment counts and open/closed states come from the issue list pages. Root causes are inferred, because the threads weren't read in full.

### 7.1 jsPDF bug classes (ranked by engagement)

| Class | Evidence (comments, state) | Likely root cause |
|---|---|---|
| Unicode / custom fonts / RTL / CJK / emoji (~400 comments) | [#12](https://github.com/parallax/jsPDF/issues/12) (166, closed), [#2968](https://github.com/parallax/jsPDF/issues/2968) (50, open: html() ignores UTF-8 fonts), [#1660](https://github.com/parallax/jsPDF/issues/1660) (51, closed: Arabic justify), [#2072](https://github.com/parallax/jsPDF/issues/2072) (20, open: emoji) | Standard-14 WinAnsi by default. TTF must be converted to a base64 JS module plus `addFileToVFS`. No shaping or BiDi engine. Note: jsPDF *does* subset fonts on the Identity-H path (`src/modules/utf8.js`). |
| html() / html2canvas quality and paging (~250) | [#339](https://github.com/parallax/jsPDF/issues/339) (70), [#1176](https://github.com/parallax/jsPDF/issues/1176) (68), [#3428](https://github.com/parallax/jsPDF/issues/3428) (42, open), [#2885](https://github.com/parallax/jsPDF/issues/2885) (20, open: huge output) | Rasterizes the DOM with html2canvas, which blurs text and bloats files. Pagination is heuristic. |
| ESM/CJS / bundler / SSR interop (~190) | [#2176](https://github.com/parallax/jsPDF/issues/2176) (69), [#956](https://github.com/parallax/jsPDF/issues/956) (39: "default is not a constructor"), [#2846](https://github.com/parallax/jsPDF/issues/2846) (32: dynamic require), [#1959](https://github.com/parallax/jsPDF/issues/1959) (14: `window` undefined in Next.js) | Several parallel builds, dynamic `require` for optional deps, browser globals touched at import time. |
| Images: quality, PNG, corruption (~160) | [#762](https://github.com/parallax/jsPDF/issues/762) (67: blur), [#862](https://github.com/parallax/jsPDF/issues/862) (32: PNG compression), [#3477](https://github.com/parallax/jsPDF/issues/3477) (26: corrupt PNG), [#3318](https://github.com/parallax/jsPDF/issues/3318) (11, open: large JPEG) | PNG decoded and re-encoded in JS. DPI and size semantics are confusing. |
| Text measurement / splitTextToSize / alignment (~125) | [#1016](https://github.com/parallax/jsPDF/issues/1016) (37), [#1719](https://github.com/parallax/jsPDF/issues/1719) (34: Unicode split), [#2011](https://github.com/parallax/jsPDF/issues/2011) (23: right-align), [#3644](https://github.com/parallax/jsPDF/issues/3644) (22: words with no spaces) | Width tables per font, whitespace edge cases, no line-break rules for long words. |
| Large documents / memory (~65) | [#844](https://github.com/parallax/jsPDF/issues/844) (21: leak with many images), [#901](https://github.com/parallax/jsPDF/issues/901) (10: 120 images crash Chrome), [#1724](https://github.com/parallax/jsPDF/issues/1724) (10: Invalid string length) | Whole document built as one binary string. |
| Bundle size / no tree-shaking (~40) | [#839](https://github.com/parallax/jsPDF/issues/839) (22, open: "Create modular build"), [#2976](https://github.com/parallax/jsPDF/issues/2976), [#3049](https://github.com/parallax/jsPDF/issues/3049) (core-js duplication) | Plugins attach to `jsPDF.API` as import side effects. |
| Types drift | [#1943](https://github.com/parallax/jsPDF/issues/1943) (13) | Hand-written `.d.ts` |
| Edit/merge existing PDFs (feature request) | [#131](https://github.com/parallax/jsPDF/issues/131) (71, open, most-commented open issue) | Out of scope for a writer (pdf-lib does it) |

### 7.2 jsPDF-AutoTable bug classes

| Class | Evidence | Likely root cause |
|---|---|---|
| Column widths / wrapping / overflow (~100) | [#37](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/37) (30), [#208](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/208) (25), [#1018](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/1018) (11, open), [#687](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/687) (open: text with no spaces overflows) | Width-distribution heuristic; wrapping delegated to `splitTextToSize` |
| rowSpan/colSpan across page breaks (~80) | [#480](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/480) (18), [#809](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/809) (14, open), [#686](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/686) (13, open) | Spanned cells are not split cleanly across pages; width math breaks with spans |
| Page breaks / startY / horizontal page break (~75) | [#690](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/690) (26), [#238](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/238) (23), [#1051](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/1051) (open) | Cursor and margin state shared with the jsPDF instance |
| Plugin / ESM / TypeScript (~70) | [#997](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/997) (18), [#848](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/848) (open: `lastAutoTable` not typed) | Prototype patching (`doc.autoTable`); `jsPDFDocument = any` |
| Styling / padding / borders (~60) | [#67](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/67) (20), [#1091](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/1091) (open) | Borders drawn over neighbouring cells |
| Unicode / RTL (~45) | [#391](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/391) (20), [#833](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/833) (open: RTL) | Inherits jsPDF's limits |
| Hook-driven content: images in cells, page numbers (~40) | [#173](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/173), [#522](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/522), [#144](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/144) | No first-class support; users rely on hooks |
| Large data blocks the UI (~15) | [#1017](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/1017) (open), [#1112](https://github.com/simonbengtsson/jsPDF-AutoTable/issues/1112) (open: 50k–100k rows) | Synchronous full layout pass |

## 8. Security history (`jspdf`; AutoTable has no advisories)

| Advisory | Affected → fixed | Issue |
|---|---|---|
| [GHSA-wfv2-pwc8-crg5](https://github.com/advisories/GHSA-wfv2-pwc8-crg5) / CVE-2026-31938 (critical) | ≤ 4.2.0 → 4.2.1 | HTML injection via `output()` new-window options |
| [GHSA-7x6v-j9x4-qf24](https://github.com/advisories/GHSA-7x6v-j9x4-qf24) / CVE-2026-31898 | ≤ 4.2.0 → 4.2.1 | PDF object injection via FreeText annotation color |
| [GHSA-p5xg-68wr-hm3m](https://github.com/advisories/GHSA-p5xg-68wr-hm3m) / CVE-2026-25940 | < 4.2.0 → 4.2.0 | AcroForm RadioButton `AS` → JS injection |
| [GHSA-9vjf-qc39-jprp](https://github.com/advisories/GHSA-9vjf-qc39-jprp) / CVE-2026-25755 | < 4.2.0 → 4.2.0 | PDF object injection via `addJS` |
| [GHSA-67pg-wm7f-q7fj](https://github.com/advisories/GHSA-67pg-wm7f-q7fj) / CVE-2026-25535 | < 4.2.0 → 4.2.0 | DoS via oversized GIF dimensions |
| [GHSA-pqxr-3g65-p328](https://github.com/advisories/GHSA-pqxr-3g65-p328) / CVE-2026-24737 | ≤ 4.0.0 → 4.1.0 | AcroForm ChoiceField JS injection |
| [GHSA-95fx-jjr5-f39c](https://github.com/advisories/GHSA-95fx-jjr5-f39c) / CVE-2026-24133 | ≤ 4.0.0 → 4.1.0 | DoS via BMP dimensions |
| [GHSA-vm32-vv63-w422](https://github.com/advisories/GHSA-vm32-vv63-w422) / CVE-2026-24043 | ≤ 4.0.0 → 4.1.0 | XMP injection via `addMetadata` |
| [GHSA-cjw8-79x6-5cj4](https://github.com/advisories/GHSA-cjw8-79x6-5cj4) / CVE-2026-24040 | ≤ 4.0.0 → 4.1.0 | `addJS` module-level state leaks between requests (Node) |
| [GHSA-f8cm-6447-x5h2](https://github.com/advisories/GHSA-f8cm-6447-x5h2) / CVE-2025-68428 (critical) | ≤ 3.0.4 → 4.0.0 | Path traversal / local file inclusion (Node build) |
| [GHSA-8mvj-3j78-4qmw](https://github.com/advisories/GHSA-8mvj-3j78-4qmw) / CVE-2025-57810 | ≤ 3.0.1 → 3.0.2 | Corrupt PNG → infinite loop |
| [GHSA-w532-jxjh-hjhj](https://github.com/advisories/GHSA-w532-jxjh-hjhj) / CVE-2025-29907 | < 3.0.1 → 3.0.1 | ReDoS via data URL |
| [GHSA-57f3-gghm-9mhc](https://github.com/advisories/GHSA-57f3-gghm-9mhc) / CVE-2021-23353 | < 2.3.1 → 2.3.1 | ReDoS in `addImage` |
| [GHSA-vh59-v9r5-4mh4](https://github.com/advisories/GHSA-vh59-v9r5-4mh4), [GHSA-3q6f-8grx-pr4v](https://github.com/advisories/GHSA-3q6f-8grx-pr4v) | < 2.0.0 → 2.0.0 | XSS via `html()` |

**Pattern:** 15 advisories. Most are injection of user strings into PDF objects (names, strings, JS, XMP) or DoS from image dimensions and regexes. The user's `^4.2.1` is currently patched.

## 9. Maintenance

- **jsPDF:** 4.2.1 released 2026-03-17, with no release in the 8 months since. Last commit 2026-09-13 (docs). 96 open issues, 21 open PRs.
- **AutoTable:** 5.0.9 released 2026-10-15. 26 open issues.
