# jspdf-lite

**Create PDF files in JavaScript, in the browser or in Node, with a library that is a fraction of the size of jsPDF.**

[![npm](https://img.shields.io/npm/v/jspdf-lite)](https://www.npmjs.com/package/jspdf-lite) ![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen) ![license](https://img.shields.io/npm/l/jspdf-lite) ![types](https://img.shields.io/badge/types-included-blue)

### 👉 [Try the live demo](https://unpkg.com/jspdf-lite/demo/index.html)

Edit an invoice, press **Generate**, and see the real PDF appear. It is built in your browser by this package; nothing is uploaded.

> **Status: early release (0.1).** Text, shapes, colours, multi-page documents, compression and a growing jsPDF-compatible class work today. Tables, images and custom fonts are the next milestone. See the status table below before using it in production.

## What is this?

`jspdf-lite` writes PDF files from code: invoices, reports, tickets, receipts, certificates. It is built as a lightweight, tree-shakeable alternative to [jsPDF](https://github.com/parallax/jsPDF) and jsPDF-AutoTable. You import only the functions you use, so your bundle only contains those.

- **Tiny.** A text-only PDF adds about **7 KB** (gzip) to your bundle. jsPDF adds about 133 KB.
- **Zero dependencies.** Installing it installs exactly one package.
- **Fast and light on memory.** About 2.8× faster and 2.2× less memory than jsPDF on a 100,000-line report, with 30% smaller output files.
- **TypeScript-first.** Strict types are included, with no `any`.
- **Safe by default.** Text is escaped and colours are validated, with no `eval`, so it works under a strict Content-Security-Policy.
- **Runs everywhere.** Browsers, Node 20.19+, Deno, Bun and Web Workers. ESM only.
- **Predictable output.** The same input gives the same bytes, which makes PDFs easy to test.

## Install

```sh
npm install jspdf-lite
```

## Quick start

```ts
import { createPdf, setFont, setFontSize, text, rect, toBytes } from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress' // optional: smaller files
import { save } from 'jspdf-lite/browser'     // browsers: download
// import { saveToFile } from 'jspdf-lite/node' // Node: write to disk

const doc = createPdf({ format: 'a4', unit: 'mm', compress: deflate })
setFont(doc, 'helvetica', 'bold')
setFontSize(doc, 20)
text(doc, 'Invoice #1042', 20, 25)
rect(doc, 20, 30, 170, 0.5, 'F')
setFont(doc, 'helvetica', 'normal')
setFontSize(doc, 12)
text(doc, 'Total: €120.00', 190, 45, { align: 'right' })

save(doc, 'invoice.pdf')       // browser download
// const bytes = toBytes(doc)  // or get a Uint8Array to send, store or email
```

## Coming from jsPDF?

The `jspdf-lite/compat` entry point offers a jsPDF-shaped class, so existing code keeps its shape while you migrate:

```ts
import { jsPDF } from 'jspdf-lite/compat'

const doc = new jsPDF({ unit: 'mm', format: 'a4' })
doc.setFontSize(18)
doc.text('Hello from jspdf-lite', 20, 20)
doc.save('hello.pdf')
```

Compat covers part of the jsPDF API today and grows with every release.

## Entry points

| Import | What you get |
|---|---|
| `jspdf-lite` | Documents and pages, the 14 standard PDF fonts, text (alignment, wrapping, justify, rotation), shapes and paths, colours, graphics state, metadata, total-pages placeholder, output as `Uint8Array`, `Blob` or data URI |
| `jspdf-lite/compress` | `deflate`: a synchronous zlib compressor for smaller files |
| `jspdf-lite/browser` | `save`, `toObjectUrl`, `openInNewWindow` (needs the `DOM` lib in `tsconfig.json`) |
| `jspdf-lite/node` | `saveToFile` |
| `jspdf-lite/compat` | jsPDF-shaped `jsPDF` class for easier migration |

## Size and speed

Measured against jsPDF 4.2.1 with the same bundler settings (esbuild, minified, gzip) and a 40-lines-per-page text report:

| | jspdf-lite | jsPDF |
|---|---:|---:|
| "Hello" PDF, bundle size (gzip) | **7.2 KB** | 133.3 KB |
| Text + shapes + compression (gzip) | **10.3 KB** | 133.3 KB |
| 100,000-line report, time | **681 ms** | 1,922 ms |
| 100,000-line report, peak memory growth | **108 MB** | 241 MB |
| 100,000-line report, file size | **2.7 MB** | 3.5 MB |

## Status

| Area | State |
|---|---|
| Documents, pages, page formats, units | Available |
| Standard fonts, text, wrapping, alignment, rotation | Available |
| Shapes, paths, colours, clipping, graphics state | Available |
| Compression, metadata, deterministic output | Available |
| jsPDF-compatible class | Partly available, growing |
| Tables (jsPDF-AutoTable features) | Next milestone |
| JPEG / PNG images | Next milestone |
| Custom fonts, Unicode, right-to-left text | Planned |
| Forms, encryption, SVG, HTML to PDF | Planned |

Text uses the standard PDF fonts, so characters outside Latin-1/WinAnsi need custom fonts, which are planned.

## Links

- [Live demo](https://unpkg.com/jspdf-lite/demo/index.html)
- [Source code on GitHub](https://github.com/parthivmali/react-jspdf-lite)
- [Report a bug or ask for a feature](https://github.com/parthivmali/react-jspdf-lite/issues)
- [Changelog](https://github.com/parthivmali/react-jspdf-lite/blob/main/CHANGELOG.md)
- [Roadmap and plan](https://github.com/parthivmali/react-jspdf-lite/blob/main/MASTER_PLAN.md)

## License

MIT. Font metrics are derived from Adobe's Core 14 AFM files.
