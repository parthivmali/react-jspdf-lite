// Removes the given directories (cross-platform `rm -rf`). Refuses paths outside the repository.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
for (const arg of process.argv.slice(2)) {
  const dir = path.resolve(root, arg)
  if (!dir.startsWith(root + path.sep)) throw new Error(`Refusing to delete outside the repo: ${dir}`)
  fs.rmSync(dir, { recursive: true, force: true })
}
