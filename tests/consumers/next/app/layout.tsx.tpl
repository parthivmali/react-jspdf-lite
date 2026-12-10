import type { ReactNode } from 'react'

export const metadata = { title: 'jspdf-lite Next.js consumer' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
