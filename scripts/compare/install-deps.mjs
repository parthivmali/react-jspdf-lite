// Installs the original packages and alternatives on demand into .compare/ (ignored by git), so they
// never become devDependencies of the workspace (PACKAGE_RECREATION.md §7.2).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const COMPARE_DEPS = {
  jspdf: '4.2.1',
  'jspdf-autotable': '5.0.9',
  'pdf-lib': '1.17.1',
  pdfmake: '0.3.15',
  tinypdf: '0.4.1',
}

const dir = path.resolve(import.meta.dirname, '..', '..', '.compare')
fs.mkdirSync(dir, { recursive: true })
const pkg = path.join(dir, 'package.json')
if (!fs.existsSync(pkg)) fs.writeFileSync(pkg, JSON.stringify({ name: 'jspdf-lite-compare', private: true, type: 'module' }, null, 2))
const specs = Object.entries(COMPARE_DEPS).map(([n, v]) => `${n}@${v}`)
execFileSync('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', ...specs], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' })
console.log(`compare deps installed in ${dir}`)
