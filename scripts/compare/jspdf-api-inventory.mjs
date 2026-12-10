// Extracts the complete public API of jspdf + jspdf-autotable from two independent sources:
//  1. their .d.ts files, parsed with the TypeScript compiler API (every interface/class member), and
//  2. a live jsPDF instance, enumerated in a child process (catches API missing from the hand-written
//     types — jsPDF #1943). The original package is only executed in that separate process.
// Writes docs/measurements/jspdf-api.json. Run after `npm run compare:deps`.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const root = path.resolve(import.meta.dirname, '..', '..')
const nm = path.join(root, '.compare', 'node_modules')
const sources = {
  jspdf: path.join(nm, 'jspdf', 'types', 'index.d.ts'),
  'jspdf-autotable': path.join(nm, 'jspdf-autotable', 'dist', 'index.d.ts'),
}

function fromTypes(pkg, file) {
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const out = {}
  const memberName = (m) => (m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) ? m.name.text : m.kind === ts.SyntaxKind.Constructor ? 'constructor' : undefined)
  const visit = (node) => {
    if ((ts.isInterfaceDeclaration(node) || ts.isClassDeclaration(node)) && node.name) {
      const owner = node.name.text
      out[owner] ??= {}
      for (const m of node.members) {
        const n = memberName(m)
        if (!n) continue
        const kind = ts.isMethodSignature(m) || ts.isMethodDeclaration(m) || ts.isConstructorDeclaration(m) || ts.isConstructSignatureDeclaration(m)
          ? 'method'
          : (m.type && ts.isFunctionTypeNode(m.type)) ? 'method' : 'property'
        out[owner][n] = kind
      }
      for (const h of node.heritageClauses ?? []) for (const t of h.types) (out[owner].__extends ??= []).push(t.expression.getText(sf))
    } else if (ts.isTypeAliasDeclaration(node)) {
      const owner = node.name.text
      if (ts.isTypeLiteralNode(node.type)) {
        out[owner] ??= {}
        for (const m of node.type.members) { const n = memberName(m); if (n) out[owner][n] = 'property' }
      } else if (ts.isUnionTypeNode(node.type)) {
        const lits = node.type.types.filter((t) => ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal)).map((t) => t.literal.text)
        if (lits.length) out[owner] = { __values: lits }
      }
    } else if (ts.isFunctionDeclaration(node) && node.name) {
      (out.__functions ??= {})[node.name.text] = 'method'
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return out
}

const types = {}
for (const [pkg, file] of Object.entries(sources)) types[pkg] = fromTypes(pkg, file)

// Runtime enumeration in a separate process.
const probe = `
import { jsPDF } from 'jspdf'
const doc = new jsPDF()
const fnNames = (o) => { const s = new Set(); for (let p = o; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const k of Object.getOwnPropertyNames(p)) if (k !== 'constructor') s.add(k); return [...s].sort() }
const out = {
  instance: fnNames(doc).filter((k) => !k.startsWith('__')).map((k) => [k, typeof doc[k]]),
  api: Object.keys(jsPDF.API).sort().map((k) => [k, typeof jsPDF.API[k]]),
  statics: Object.getOwnPropertyNames(jsPDF).filter((k) => !['length', 'name', 'prototype'].includes(k)).sort().map((k) => [k, typeof jsPDF[k]]),
  acroForm: Object.keys(jsPDF.AcroForm ?? {}).sort(),
  context2d: fnNames(doc.context2d).filter((k) => !k.startsWith('_')).map((k) => { let t; try { t = typeof doc.context2d[k] } catch { t = 'accessor' } return [k, t] }),
  internal: Object.keys(doc.internal).sort().map((k) => [k, typeof doc.internal[k]]),
  internalPageSize: Object.keys(doc.internal.pageSize).sort(),
  outputTypes: ['arraybuffer','blob','bloburi','bloburl','datauristring','dataurlstring','datauri','dataurl','dataurlnewwindow','pdfobjectnewwindow','pdfjsnewwindow'],
}
console.log(JSON.stringify(out))
`
const runtime = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: path.join(root, '.compare'), encoding: 'utf8' }))

const version = (n) => JSON.parse(fs.readFileSync(path.join(nm, n, 'package.json'), 'utf8')).version
const result = {
  generated: new Date().toISOString().slice(0, 10),
  versions: { jspdf: version('jspdf'), 'jspdf-autotable': version('jspdf-autotable') },
  types,
  runtime,
}
const dest = path.join(root, 'docs', 'measurements', 'jspdf-api.json')
fs.mkdirSync(path.dirname(dest), { recursive: true })
fs.writeFileSync(dest, JSON.stringify(result, null, 2) + '\n')

const count = (o) => Object.values(o).reduce((n, v) => n + Object.keys(v).filter((k) => !k.startsWith('__')).length, 0)
console.log(`jspdf ${result.versions.jspdf}: ${Object.keys(types.jspdf).length} declarations, ${count(types.jspdf)} typed members`)
console.log(`jspdf-autotable ${result.versions['jspdf-autotable']}: ${Object.keys(types['jspdf-autotable']).length} declarations, ${count(types['jspdf-autotable'])} typed members`)
console.log(`runtime: ${runtime.instance.length} instance members, ${runtime.api.length} jsPDF.API, ${runtime.statics.length} statics, ${runtime.context2d.length} context2d members`)
const typedJsPDF = new Set(Object.keys(types.jspdf.jsPDF ?? {}))
const untyped = runtime.instance.filter(([k, t]) => t === 'function' && !typedJsPDF.has(k)).map(([k]) => k)
console.log(`runtime methods missing from jsPDF's own .d.ts: ${untyped.length}`)
console.log(untyped.join(' '))
