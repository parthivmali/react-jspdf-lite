// Builds with Rollup's JS API + @rollup/plugin-node-resolve (browser field/conditions): the browser app
// (dist/main.js) and the tree-shaking probe (dist-treeshake/treeshake.js). Any warning fails the build.
import { nodeResolve } from '@rollup/plugin-node-resolve'
import { rollup } from 'rollup'

const warnings = []
for (const [input, file] of [['main.js', 'dist/main.js'], ['treeshake.js', 'dist-treeshake/treeshake.js']]) {
  const bundle = await rollup({ input, plugins: [nodeResolve({ browser: true })], onwarn: (w) => warnings.push(w.message) })
  await bundle.write({ file, format: 'es' })
  await bundle.close()
}
if (warnings.length) throw new Error(`bundler warnings:\n${warnings.join('\n')}`)
