// Real-browser suite: tests/browser/**/*.browser.test.ts in Chromium, Firefox and WebKit (Vitest browser
// mode + Playwright). Run with `npx vitest run -c vitest.browser.config.ts`. No coverage here: the
// Node suite (vitest.config.ts) owns the 100% coverage gate.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { playwright } from '@vitest/browser-playwright'
import type { Download } from 'playwright'
import { defineConfig } from 'vitest/config'
import type { BrowserCommand } from 'vitest/node'

const entries = path.resolve(import.meta.dirname, 'src/lib/entries')

// Download capture through Playwright's `download` event (the test page cannot see the browser's
// download manager). `armDownload` must run before the click; `takeDownload` waits for the file.
// Downloads are matched by filename, so a late download from an earlier test is not picked up.
const pendingDownloads = new Map<string, Promise<Download>>()

const armDownload: BrowserCommand<[filename: string]> = (ctx, filename) => {
  const waiting = ctx.page.waitForEvent('download', { predicate: (d) => d.suggestedFilename() === filename, timeout: 15_000 })
  waiting.catch(() => undefined) // reported by takeDownload
  pendingDownloads.set(ctx.sessionId, waiting)
}

const takeDownload: BrowserCommand<[], Promise<{ filename: string; size: number; sha256: string }>> = async (ctx) => {
  const waiting = pendingDownloads.get(ctx.sessionId)
  if (!waiting) throw new Error('takeDownload() called without armDownload()')
  pendingDownloads.delete(ctx.sessionId)
  const download = await waiting
  const file = await download.path()
  const bytes = await readFile(file)
  await download.delete()
  return { filename: download.suggestedFilename(), size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}

export default defineConfig({
  resolve: {
    // Same public-name aliases as vitest.config.ts, so browser tests import jspdf-lite like users do.
    alias: [
      { find: /^jspdf-lite\/([\w-]+)$/, replacement: `${entries}/$1.ts` },
      { find: /^jspdf-lite$/, replacement: `${entries}/index.ts` },
    ],
  },
  // Pre-bundle pdf.js up front so Vite does not re-optimise (and reload the page) mid-run.
  optimizeDeps: { include: ['pdfjs-dist'] },
  test: {
    include: ['tests/browser/**/*.browser.test.ts'],
    testTimeout: 30_000,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({ contextOptions: { acceptDownloads: true } }),
      instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }],
      commands: { armDownload, takeDownload },
    },
  },
})
