// Production builds with webpack 5's Node API: the browser app (dist/main.js) and the tree-shaking
// probe (dist-treeshake/treeshake.js). Errors and warnings fail the build.
import path from 'node:path'
import webpack from 'webpack'

const here = import.meta.dirname
const pack = (entry, outDir) => new Promise((resolve, reject) => {
  webpack({
    mode: 'production', target: 'web', context: here, entry: `./${entry}`, devtool: false,
    output: { path: path.join(here, outDir), filename: entry, clean: true },
  }, (err, stats) => {
    if (err) return reject(err)
    if (stats.hasErrors() || stats.hasWarnings()) return reject(new Error(stats.toString('errors-warnings')))
    resolve()
  })
})

await pack('main.js', 'dist')
await pack('treeshake.js', 'dist-treeshake')
