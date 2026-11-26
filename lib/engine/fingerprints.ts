// Two layers of browser identity:
//
// 1. PRESET — the OS + language base (a "US Windows box", a "UK Windows box").
//    The userAgent platform and locale agree with each other; never mix (an
//    es-MX locale on a London timezone is itself a detection tell). Timezone
//    normally comes from the profile's IP (where the proxy exits), so the clock
//    always matches the IP's location.
//
// 2. DEVICE — generated ONCE per profile when it's created and stored with it,
//    so every profile is a different machine and stays the SAME machine every
//    launch: CPU cores, memory, graphics card (WebGL vendor/renderer), and a
//    private noise seed that makes its canvas + audio fingerprints unique.
//    Two profiles on the same computer therefore never present the same device.
//    Combined with each profile's own Chromium storage (cookies, localStorage,
//    IndexedDB — where sites keep their device IDs), they look like unrelated
//    devices to Reddit.

export type Fingerprint = {
  userAgent: string
  viewport: { width: number; height: number }
  deviceScaleFactor: number
  locale: string
  timezoneId: string
  platform: string
}

export const FINGERPRINTS: Record<string, Fingerprint> = {
  "us-win": {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    viewport: { width: 1536, height: 864 },
    deviceScaleFactor: 1.25,
    locale: "en-US",
    timezoneId: "America/New_York",
    platform: "Win32",
  },
  "us-mac": {
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36",
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    locale: "en-US",
    timezoneId: "America/New_York",
    platform: "MacIntel",
  },
  "mx-win": {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 1,
    locale: "es-MX",
    timezoneId: "America/Mexico_City",
    platform: "Win32",
  },
  "gb-win": {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 1,
    locale: "en-GB",
    timezoneId: "Europe/London",
    platform: "Win32",
  },
  "ro-win": {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 1,
    locale: "ro-RO",
    timezoneId: "Europe/Bucharest",
    platform: "Win32",
  },
}

export const FINGERPRINT_PRESETS = Object.keys(FINGERPRINTS)

export const PRESET_LABELS: Record<string, string> = {
  "us-win": "US · Windows",
  "us-mac": "US · Mac",
  "mx-win": "Mexico · Windows",
  "gb-win": "UK · Windows",
  "ro-win": "Romania · Windows",
}

export function resolveFingerprint(preset: string): Fingerprint {
  const fp = FINGERPRINTS[preset]
  if (!fp) throw new Error(`unknown fingerprint preset "${preset}" — known: ${FINGERPRINT_PRESETS.join(", ")}`)
  return fp
}

export type Device = {
  seed: number // drives the canvas + audio noise — unique per profile
  hardwareConcurrency: number
  deviceMemory: number
  gpuVendor: string
  gpuRenderer: string
  gpuLabel: string // short human name for the UI
}

// Real-world machine configurations. GPU and core count are picked together
// so a profile never claims e.g. a budget laptop iGPU with 24 cores.
type Machine = { gpu: string; vendor: string; renderer: string; cores: number[]; memory: number[] }

const d3d = (brand: string, model: string) => `ANGLE (${brand}, ${model} Direct3D11 vs_5_0 ps_5_0, D3D11)`

const WINDOWS: Machine[] = [
  { gpu: "Intel UHD 620", vendor: "Google Inc. (Intel)", renderer: d3d("Intel", "Intel(R) UHD Graphics 620"), cores: [4, 8], memory: [8] },
  { gpu: "Intel UHD 630", vendor: "Google Inc. (Intel)", renderer: d3d("Intel", "Intel(R) UHD Graphics 630"), cores: [6, 8, 12], memory: [8] },
  { gpu: "Intel Iris Xe", vendor: "Google Inc. (Intel)", renderer: d3d("Intel", "Intel(R) Iris(R) Xe Graphics"), cores: [8, 12, 16], memory: [8] },
  { gpu: "AMD Radeon", vendor: "Google Inc. (AMD)", renderer: d3d("AMD", "AMD Radeon(TM) Graphics"), cores: [8, 12, 16], memory: [8] },
  { gpu: "Radeon RX 580", vendor: "Google Inc. (AMD)", renderer: d3d("AMD", "AMD Radeon RX 580 2048SP"), cores: [6, 8, 12], memory: [8] },
  { gpu: "GTX 1650", vendor: "Google Inc. (NVIDIA)", renderer: d3d("NVIDIA", "NVIDIA GeForce GTX 1650"), cores: [8, 12], memory: [8] },
  { gpu: "GTX 1060", vendor: "Google Inc. (NVIDIA)", renderer: d3d("NVIDIA", "NVIDIA GeForce GTX 1060 6GB"), cores: [4, 6, 8], memory: [8] },
  { gpu: "RTX 2060", vendor: "Google Inc. (NVIDIA)", renderer: d3d("NVIDIA", "NVIDIA GeForce RTX 2060"), cores: [8, 12, 16], memory: [8] },
  { gpu: "RTX 3060", vendor: "Google Inc. (NVIDIA)", renderer: d3d("NVIDIA", "NVIDIA GeForce RTX 3060"), cores: [12, 16], memory: [8] },
  { gpu: "RTX 3070", vendor: "Google Inc. (NVIDIA)", renderer: d3d("NVIDIA", "NVIDIA GeForce RTX 3070"), cores: [12, 16, 20], memory: [8] },
  { gpu: "RTX 4060", vendor: "Google Inc. (NVIDIA)", renderer: d3d("NVIDIA", "NVIDIA GeForce RTX 4060"), cores: [16, 20, 24], memory: [8] },
]

const MAC: Machine[] = [
  { gpu: "Apple M1", vendor: "Google Inc. (Apple)", renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)", cores: [8], memory: [8] },
  { gpu: "Apple M1 Pro", vendor: "Google Inc. (Apple)", renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)", cores: [8, 10], memory: [8] },
  { gpu: "Apple M2", vendor: "Google Inc. (Apple)", renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)", cores: [8], memory: [8] },
  { gpu: "Apple M3", vendor: "Google Inc. (Apple)", renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)", cores: [8], memory: [8] },
]

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]

export function generateDevice(preset: string): Device {
  const fp = resolveFingerprint(preset)
  const m = pick(fp.platform === "MacIntel" ? MAC : WINDOWS)
  return {
    seed: Math.floor(Math.random() * 0xffffffff) >>> 0,
    hardwareConcurrency: pick(m.cores),
    deviceMemory: pick(m.memory),
    gpuVendor: m.vendor,
    gpuRenderer: m.renderer,
    gpuLabel: m.gpu,
  }
}

export function parseDevice(json: string | null | undefined): Device | null {
  if (!json) return null
  try {
    const d = JSON.parse(json)
    return typeof d?.seed === "number" ? (d as Device) : null
  } catch {
    return null
  }
}

// What the UI shows for a profile's device, e.g. "Windows · RTX 3060 · 12 cores".
export function deviceSummary(preset: string, d: Device | null): string {
  const os = FINGERPRINTS[preset]?.platform === "MacIntel" ? "Mac" : "Windows"
  if (!d) return os
  return `${os} · ${d.gpuLabel} · ${d.hardwareConcurrency} cores · #${d.seed.toString(16).slice(0, 6)}`
}
