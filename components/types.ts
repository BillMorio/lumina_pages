// Shapes the pages get from the API (see lib/engine/views.ts).
export type ProjectRef = { id: number; name: string; color: string }

export type IpRef = { id: number; name: string; proxy_server: string; timezone: string | null }

export type ProfileView = {
  id: number
  name: string
  ip_id: number | null
  project_id: number | null
  fingerprint_preset: string
  timezone_override: string | null
  username: string | null
  password: string | null
  email: string | null
  twofa: string | null
  notes: string | null
  subreddits: string | null
  status: string
  host: string | null // computer it's open on right now
  heartbeat_at: string | null
  last_used_by: string | null
  last_host: string | null
  reddit_status: string | null
  link_karma: number | null
  comment_karma: number | null
  reddit_created_at: string | null
  email_verified: boolean | null
  status_checked_at: string | null
  created_at: string
  last_used_at: string | null
  running: boolean
  onThisComputer: boolean
  hasCookies: boolean
  device: string
  ip: IpRef | null
}

export type IpView = {
  id: number
  name: string
  proxy_server: string
  proxy_username: string | null
  proxy_password: string | null
  timezone: string | null
  notes: string | null
  last_tested_at: string | null
  last_test_ok: boolean | null
  last_test_ip: string | null
  last_test_detail: string | null
  last_test_source: string | null
  created_at: string
  profiles: { id: number; name: string; username: string | null; running: boolean; project_id: number | null }[]
}

export const PRESETS = [
  { key: "us-win", label: "US · Windows" },
  { key: "us-mac", label: "US · Mac" },
  { key: "gb-win", label: "UK · Windows" },
  { key: "mx-win", label: "Mexico · Windows" },
  { key: "ro-win", label: "Romania · Windows" },
]

// Common exit-location timezones for the pickers (free text is accepted too).
export const TIMEZONES = [
  "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles",
  "America/Anchorage", "Pacific/Honolulu", "America/Toronto", "America/Vancouver", "America/Mexico_City",
  "Europe/London", "Europe/Dublin", "Europe/Paris", "Europe/Berlin", "Europe/Madrid", "Europe/Amsterdam",
  "Europe/Bucharest", "Australia/Sydney",
]

export function proxyHost(server: string) {
  return server.replace(/^[a-z]+:\/\//i, "")
}

export function monogram(name: string) {
  const parts = name.replace(/[_.-]+/g, " ").trim().split(/\s+/)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || name.slice(0, 2).toUpperCase()
}

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return "never"
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return "—"
  const d = (Date.now() - t) / 1000
  if (d < 45) return "just now"
  if (d < 3600) return `${Math.floor(d / 60)}m ago`
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`
  return `${Math.floor(d / 86400)}d ago`
}
