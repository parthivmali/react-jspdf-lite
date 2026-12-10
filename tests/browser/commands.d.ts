// Types of the custom browser commands defined in vitest.browser.config.ts.
import 'vitest/browser'

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Starts listening for the next Playwright `download` event of this test session with this filename. */
    armDownload: (filename: string) => Promise<void>
    /** Waits for the armed download and returns its suggested filename, size and SHA-256 (hex). */
    takeDownload: () => Promise<{ filename: string; size: number; sha256: string }>
  }
}
