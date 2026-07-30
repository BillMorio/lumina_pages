import type { Metadata } from "next"
import { Manrope, IBM_Plex_Mono, Instrument_Serif } from "next/font/google"
import "./globals.css"

const manrope = Manrope({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700"], variable: "--font-manrope" })
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono" })
const instrumentSerif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["italic", "normal"], variable: "--font-serif" })

export const metadata: Metadata = {
  title: "Lumina Pages",
  description: "Local-first platform for running multiple social media accounts at scale.",
  icons: { icon: "/logo.webp" },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${plexMono.variable} ${instrumentSerif.variable}`}>
      <body>{children}</body>
    </html>
  )
}
