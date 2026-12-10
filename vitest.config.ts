import path from 'node:path'
import { defineConfig } from 'vitest/config'

const entries = path.resolve(import.meta.dirname, 'src/lib/entries')

export default defineConfig({
  resolve: {
    // Tests import the package by its public name (PACKAGE_RECREATION.md §14), resolved to the source
    // entry files, so a missing export fails a test.
    alias: [
      { find: /^jspdf-lite\/([\w-]+)$/, replacement: `${entries}/$1.ts` },
      { find: /^jspdf-lite$/, replacement: `${entries}/index.ts` },
    ],
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // Real-browser tests run with vitest.browser.config.ts (npm run test:browser).
    exclude: ['tests/browser/**', 'node_modules/**'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts'],
      reporter: ['text-summary', 'json-summary', 'html'],
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
})
