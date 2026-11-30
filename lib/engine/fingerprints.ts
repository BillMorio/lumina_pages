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
  "us-win": "US English",
  "us-mac": "US English",
  "mx-win": "Mexico · Spanish",
  "gb-win": "UK English",
  "ro-win": "Romania · Romanian",
}

export function resolveFingerprint(preset: string): Fingerprint {
  const fp = FINGERPRINTS[preset]
  if (!fp) throw new Error(`unknown fingerprint preset "${preset}" — known: ${FINGERPRINT_PRESETS.join(", ")}`)
  return fp
}

// What one computer reports: CPU cores, memory and graphics card.
export type DeviceVariant = {
  hardwareConcurrency: number
  deviceMemory: number
  gpuVendor: string
  gpuRenderer: string
  gpuLabel: string // short human name for the UI
}

// A profile's device, kept for life. The browser always reports the REAL
// operating system and Chrome version of the computer it runs on (faking
// those is what made earlier builds inconsistent), so each profile carries a
// matching PC variant AND a matching Mac variant — whichever computer opens
// it, the graphics card and CPU it reports fit that kind of computer.
export type Device = {
  v: 2
  seed: number // drives the canvas + audio noise — unique per profile
  windows: DeviceVariant
  mac: DeviceVariant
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

function variantFrom(m: Machine, rnd: () => number): DeviceVariant {
  const at = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]
  return { hardwareConcurrency: at(m.cores), deviceMemory: at(m.memory), gpuVendor: m.vendor, gpuRenderer: m.renderer, gpuLabel: m.gpu }
}

// Deterministic pick from the seed, used when upgrading old single-variant
// devices, so an upgraded profile always gets the same missing half.
function seeded(seed: number) {
  let t = seed >>> 0
  return () => {
    t = (t + 0x6d2b79f5) >>> 0
    let x = Math.imul(t ^ (t >>> 15), t | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// `preset` is kept for call-site compatibility; the device no longer depends on it.
export function generateDevice(_preset?: string): Device {
  return {
    v: 2,
    seed: Math.floor(Math.random() * 0xffffffff) >>> 0,
    windows: variantFrom(pick(WINDOWS), Math.random),
    mac: variantFrom(pick(MAC), Math.random),
  }
}

export function parseDevice(json: string | null | undefined): Device | null {
  if (!json) return null
  try {
    const d = JSON.parse(json)
    if (typeof d?.seed !== "number") return null
    if (d.v === 2 && d.windows && d.mac) return d as Device
    // Upgrade a v1 (single-OS) device: keep what it had, derive the other half.
    const old: DeviceVariant = {
      hardwareConcurrency: d.hardwareConcurrency, deviceMemory: d.deviceMemory,
      gpuVendor: d.gpuVendor, gpuRenderer: d.gpuRenderer, gpuLabel: d.gpuLabel,
    }
    const rnd = seeded(d.seed)
    const isMac = /apple/i.test(String(d.gpuVendor))
    return {
      v: 2,
      seed: d.seed,
      windows: isMac ? variantFrom(WINDOWS[Math.floor(rnd() * WINDOWS.length)], rnd) : old,
      mac: isMac ? old : variantFrom(MAC[Math.floor(rnd() * MAC.length)], rnd),
    }
  } catch {
    return null
  }
}

// What the UI shows for a profile's device, e.g. "PC: RTX 3060 · Mac: Apple M2 · #1a2b3c".
export function deviceSummary(_preset: string, d: Device | null): string {
  if (!d) return "Device not generated yet"
  return `PC: ${d.windows.gpuLabel} · Mac: ${d.mac.gpuLabel} · #${d.seed.toString(16).slice(0, 6)}`
}
