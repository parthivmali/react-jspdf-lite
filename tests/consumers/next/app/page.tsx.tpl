// Server component: rendering it (at build and on request) evaluates the client component's imports
// on the server, which proves jspdf-lite and /browser are SSR-safe.
import PdfClient from './pdf-client'

export default function Page() {
  return (
    <main>
      <h1>jspdf-lite + Next.js</h1>
      <PdfClient />
    </main>
  )
}
