/* global require, console, process */
/* eslint-disable @typescript-eslint/no-require-imports -- this consumer exists to test require(esm) */
// CommonJS consumer of the ESM-only package via Node's require(esm) (unflagged in Node 20.19+ / 22.12+).
// Writes out.pdf for scripts/consumer-smoke.mjs to validate.
'use strict'
const core = require('jspdf-lite')
const { deflate } = require('jspdf-lite/compress')
const { saveToFile } = require('jspdf-lite/node')
const browser = require('jspdf-lite/browser')
const pkg = require('jspdf-lite/package.json')

if (!process.features.require_module) throw new Error('this Node has no require(esm)')
if (typeof core.createPdf !== 'function' || typeof browser.save !== 'function') throw new Error('missing exports')
const doc = core.createPdf({ compress: deflate })
core.text(doc, 'Hello from Node require(esm)', 10, 10)
const bytes = core.toBytes(doc)
if (!(bytes instanceof Uint8Array) || bytes.length < 200) throw new Error('bad output')
saveToFile(doc, 'out.pdf').then(
  () => console.log(`${pkg.name}@${pkg.version} ${bytes.length} bytes`),
  (e) => { console.error(e); process.exitCode = 1 },
)
