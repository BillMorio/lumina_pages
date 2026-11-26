// Lumina Threads is Reddit-only. Platform metadata + small input normalizers.
export type PlatformKey = "reddit"

export const PLATFORM: PlatformKey = "reddit"

export const PLATFORMS: { key: PlatformKey; label: string; color: string }[] = [
  { key: "reddit", label: "Reddit", color: "#FF4500" },
]

export const PLATFORM_MAP = Object.fromEntries(PLATFORMS.map((p) => [p.key, p])) as Record<PlatformKey, (typeof PLATFORMS)[number]>

// "1.2.3.4:443" → "http://1.2.3.4:443". Proxies here are HTTP(S) proxies, so a
// bare host:port gets the http:// scheme Chromium expects.
export function normalizeProxyServer(raw: unknown): string {
  const s = String(raw ?? "").trim()
  if (!s) return ""
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `http://${s}`
}

// Optional text field from a request body: undefined stays undefined (leave
// it alone), anything blank becomes null, everything else is trimmed.
export function optText(v: unknown): string | null | undefined {
  if (v === undefined) return undefined
  if (v === null) return null
  const s = String(v).trim()
  return s ? s : null
}

// "r/foo, bar  /r/baz" → "foo, bar, baz" (or null when empty). Used by the API
// so stored values are clean no matter what the client sent.
export function normalizeSubreddits(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined
  if (raw === null) return null
  const list = String(raw)
    .split(/[,\s]+/)
    .map((x) => x.replace(/^\/?r\//i, "").trim())
    .filter(Boolean)
  return list.length ? Array.from(new Set(list)).join(", ") : null
}

// "u/name" or "/u/name" → "name".
export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^\/?u\//i, "")
}

export function platformColor(key: string): string {
  return PLATFORM_MAP[key as PlatformKey]?.color ?? "#FF4500"
}
export function platformLabel(key: string): string {
  return PLATFORM_MAP[key as PlatformKey]?.label ?? key
}
