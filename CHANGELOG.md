# Changelog

All notable changes are recorded here ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/)). Size-budget increases must be listed with a reason.

## [0.1.2] - 2026-12-10

### Changed
- Package metadata now carries the GitHub repository, issue tracker and author, so the npm page shows the Repository and Issues links. README gained a Links section.

## [0.1.1] - 2026-12-03

### Added
- Live demo page (`demo/index.html`, 7.9 KB, the only non-library file in the package; the size budget rises from 54.9 to 59.0 KB packed because of it). It is served from the tarball by unpkg.com and linked as the package homepage.
- README rewritten as the npm landing page: what the package is, demo link, install, quick start, jsPDF migration, measured size and speed, and a status table.

### Changed
- The package manifest no longer has placeholder GitHub links (there is no public repository yet).

## [0.1.0] - 2026-12-03

First publish (milestone M1 plus the first part of the jsPDF-compatible class).

## [Unreleased]

### Added (M1, 2026-11-30)
- Core PDF writer: indirect objects, xref, trailer, output as byte chunks.
- Documents and pages: all jsPDF page formats, orientations and units; add, insert, move, delete and select pages.
- Standard-14 fonts with Adobe AFM metrics and WinAnsi encoding. Unmappable characters produce a `W_UNMAPPABLE_CHAR` warning.
- Text: alignment, metric-based baselines, wrapping (`maxWidth`), justification through TJ offsets (works for every font type), rotation, character spacing, horizontal scale and rendering modes.
- Measurement: `getTextWidth`, `getTextDimensions`, and `splitTextToSize`, which breaks long words with no spaces.
- Shapes and paths: line, lines, rect, roundedRect, ellipse, circle, triangle, moveTo/lineTo/curveTo/closePath, paint and clip.
- Colours: gray, RGB, hex and CMYK, validated as numbers. Line width, cap, join, dash and miter limit.
- Graphics state save/restore. Each page emits only the state operators that change.
- Document properties, language, creation date, file ID, and the total-pages alias.
- Output: `toBytes`, `toArrayBuffer`, `toBlob` and `toDataUri`.
- `jspdf-lite/compress`: a synchronous zlib `deflate` that picks stored, fixed or dynamic Huffman per block.
- `jspdf-lite/browser` (`save`, `toObjectUrl`, `openInNewWindow`) and `jspdf-lite/node` (`saveToFile`).

### Changed (M1 hardening to PACKAGE_RECREATION v2, 2026-11-30)
- **Deterministic output by default (§9.1 #11):** no `/CreationDate` unless `creationDate`/`setCreationDate` is set. The file ID is now a content hash (`hash128`) instead of a random value. jsPDF's "current date" default will live in `/compat`.
- File ID hash switched to a single-pass, four-lane variant: the profile showed the first version taking 16% of output time. All golden files were regenerated, because only the `/ID` bytes changed.
- Each page's content is now joined once per write, just before that page is written. It used to be joined twice, once for the ID and once for output. The ID hashes the page chunks directly. Golden `/ID` bytes were regenerated again.
- **Memory:** page content is merged into flat blocks every 8 operators (`pushContent`). Operator strings built with `+=` are V8 ropes that kept every small piece alive, measured at about 1.6 KB per chunk. Heap after building 100k lines fell from 177 MB to 27 MB.
- **Speed/memory:** deflate's hash, chain and token tables are sized to the input instead of a fixed ~384 KB per call. Output bytes are unchanged (deflate output lock).
- Net effect vs jspdf 4.2.1 (`docs/COMPARISON.md`): at 100k lines 2.82× faster and 2.22× less peak memory, up from 1.69× faster and 5% *more* memory.
- `wrapParagraph` was simplified (one path for line starts). Output is unchanged.
- `PdfWriter.stream()` accepts only bytes.

### Fixed (2026-11-30, found by the new browser and bundler matrices)
- `openInNewWindow` returned `null` even when the tab opened, because the `'noopener'` window feature makes `window.open` return null by spec. It now opens without that feature and clears `win.opener` (same isolation), so a blocked popup (`null`) can be told apart from an opened one. Found in Chromium, Firefox and WebKit.
- **Public API change (type only):** `toBytes()` returns `Uint8Array<ArrayBuffer>` instead of `Uint8Array`, so the bytes can be passed to `new Response(...)` and `new Blob([...])` without a cast in TypeScript ≥ 5.7. Found by the Next.js consumer's route handler. `etc/jspdf-lite.api.md` was updated.

### Added (2026-12-01): `jspdf-lite/compat`
- New entry point: a jsPDF-shaped `jsPDF` class. Change `import { jsPDF } from 'jspdf'` to `'jspdf-lite/compat'`. It implements the 170 jsPDF 4.2.1 API items the current core can back; later features are absent until their milestone (no throwing stubs). 19.7 KB gzip (budget 21 KB; plan target 35 KB).
- Differential tests (`tests/differential.test.ts`): 81 scenarios run through real jsPDF and compat, comparing page sizes, pdf.js text positions (0.05 pt) and rendered pixels (largest scenario difference 1.1%; most are 0.000%). Intentional differences carry the ledger id in the test name: exact AFM widths (jspdf#3984, #2011), charSpace included in alignment (#3406, #3735, #3299), centred rotated text (#3206, #976, #3587), multi-line text dimensions (#1933, #370).
- Compat bugs found and fixed by running real jsPDF: `restoreGraphicsState` now restores font, size and text colour; `addPage` orientation is case-sensitive like jsPDF; `getFont().encoding` is `null` for Symbol/ZapfDingbats.

### Added (2026-11-30)
- Real-browser suite (`npm run test:browser`): Chromium, Firefox and WebKit through Vitest browser mode + Playwright, 26 tests each. Covers creation, all outputs, `save()` with a real download, `toObjectUrl`, a Web Worker, and byte-for-byte parity with Node.
- Bundler matrix (`npm run consumers`): Node ESM, Node `require(esm)`, TypeScript `bundler`/`node16`/`nodenext`, Vite 8, webpack 5, Rollup 4, esbuild and Next.js 16 (SSR build, route handler, client component). Each installs the packed tarball: one package, a valid PDF, and a tree-shaking check. `npm run check` runs the fast subset (`consumers:quick`); CI runs the full matrix as its own job.
- `npm run ci:local` runs the CI workflow's jobs on this machine.
- Issue ledger: all 3,570 previously unclassified issues triaged against `.compare/classify/RUBRIC.md` into `planned` (milestone + regression-test hint), `not-applicable` (standard reasons; dependency issues are linked to the new `RT-ZERO-DEPS` test) or `out-of-scope` (editing existing PDFs, per the Gate A decision).

### Added (M1 hardening)
- Non-regression locks:
  - byte-exact golden PDFs (`tests/golden/`),
  - a public API report (`etc/jspdf-lite.api.md`, `npm run api:check`),
  - type tests,
  - a performance baseline (`npm run bench:check`),
  - `publint` and `attw`.
- `docs/API_COVERAGE.md`: all 933 jsPDF 4.2.1 + AutoTable 5.0.9 API items, extracted from their types and from a live instance, each mapped to a milestone (`npm run api:coverage`).
- Issue ledger `tests/issues/ledger.json`: every jsPDF (2,604) and AutoTable (957) issue plus 15 advisories, checked by `npm run issues:check`.
- Test modes: a fast default suite and `npm run test:full`. Mutation testing with Stryker (`npm run mutation`).

### Size budgets (initial)
- Text only ≤ 8 KB gz · text + shapes ≤ 9 · text + compression ≤ 11 · whole main entry ≤ 11 · compress ≤ 3 · browser helpers ≤ 3.
