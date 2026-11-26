import type { Metadata } from "next"
import { Reddit_Mono } from "next/font/google"
import "./globals.css"

// Reddit Sans isn't in this Next.js version's built-in Google font list, so it
// loads from Google Fonts directly (<link> below); Reddit Mono is built in.
const redditMono = Reddit_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono" })

export const metadata: Metadata = {
  title: "Lumina Threads",
  description: "Local-first platform for creating, warming and running Reddit accounts at scale.",
  icons: { icon: "/logo.svg" },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={redditMono.variable}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Reddit+Sans:wght@300..800&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  )
}
