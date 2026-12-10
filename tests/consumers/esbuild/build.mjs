// Minified builds with esbuild's JS API: the browser app (dist/main.js) and the tree-shaking probe
// (dist-treeshake/treeshake.js). Any warning fails the build.
import { build } from 'esbuild'

for (const [entry, outfile] of [['main.js', 'dist/main.js'], ['treeshake.js', 'dist-treeshake/treeshake.js']]) {
  const r = await build({
    entryPoints: [entry], outfile, bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022', logLevel: 'silent',
  })
  if (r.warnings.length) throw new Error(`bundler warnings:\n${r.warnings.map((w) => w.text).join('\n')}`)
}
