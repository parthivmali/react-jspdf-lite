// Production builds with Vite's JS API: the browser app (index.html -> dist/) and the tree-shaking
// probe as a library entry (dist-treeshake/). Any bundler warning fails the build.
import path from 'node:path'
import { build } from 'vite'

const here = import.meta.dirname
const warnings = []
const onwarn = (w) => warnings.push(w.message ?? String(w))
const common = { root: here, configFile: false, logLevel: 'warn' }

await build({ ...common, build: { outDir: 'dist', emptyOutDir: true, rolldownOptions: { onwarn } } })
await build({
  ...common,
  build: {
    outDir: 'dist-treeshake', emptyOutDir: true, minify: true,
    lib: { entry: path.join(here, 'treeshake.js'), formats: ['es'], fileName: 'treeshake' },
    rolldownOptions: { onwarn },
  },
})
if (warnings.length) throw new Error(`bundler warnings:\n${warnings.join('\n')}`)
