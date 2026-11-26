// Request-body parsing for profiles and IPs, shared by the create (POST) and
// edit (PUT) routes. On edit, a missing key means "leave it as it is".
import { getIp, getProject, type ProfileInput, type IpInput } from "./store"
import { FINGERPRINTS } from "./fingerprints"
import { normalizeSubreddits, normalizeUsername, normalizeProxyServer, optText } from "@/lib/platforms"

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

// "" / null → null (no IP / Unassigned); otherwise it must be a real row.
async function optRef(v: unknown, exists: (id: number) => Promise<unknown>, what: string): Promise<Result<number | null | undefined>> {
  if (v === undefined) return { ok: true, data: undefined }
  if (v === null || v === "") return { ok: true, data: null }
  const id = Number(v)
  if (!Number.isInteger(id) || !(await exists(id))) return { ok: false, error: `${what} not found` }
  return { ok: true, data: id }
}

function isTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export async function parseProfileBody(body: Record<string, unknown>, creating: boolean): Promise<Result<Partial<ProfileInput>>> {
  const out: Partial<ProfileInput> = {}

  if (creating || body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : ""
    if (!name) return { ok: false, error: "Give the profile a name" }
    out.name = name
  }

  const ip = await optRef(body.ip_id, getIp, "IP")
  if (!ip.ok) return ip
  out.ip_id = ip.data

  const project = await optRef(body.project_id, getProject, "Project")
  if (!project.ok) return project
  out.project_id = project.data

  if (body.fingerprint_preset !== undefined) {
    if (typeof body.fingerprint_preset !== "string" || !FINGERPRINTS[body.fingerprint_preset]) {
      return { ok: false, error: "Unknown device type" }
    }
    out.fingerprint_preset = body.fingerprint_preset
  }

  const tz = optText(body.timezone_override)
  if (tz && !isTimezone(tz)) return { ok: false, error: `"${tz}" isn't a timezone (use e.g. America/Denver)` }
  out.timezone_override = tz

  const username = optText(body.username)
  out.username = username ? normalizeUsername(username) || null : username
  out.password = optText(body.password)
  out.email = optText(body.email)
  out.twofa = optText(body.twofa)
  out.notes = optText(body.notes)
  out.subreddits = normalizeSubreddits(body.subreddits === "" ? null : body.subreddits)
  return { ok: true, data: out }
}

export function parseIpBody(body: Record<string, unknown>, creating: boolean): Result<Partial<IpInput>> {
  const out: Partial<IpInput> = {}

  if (creating || body.proxy_server !== undefined) {
    const server = normalizeProxyServer(body.proxy_server)
    if (!server) return { ok: false, error: "Enter the proxy address (host:port)" }
    try {
      const u = new URL(server)
      if (!u.hostname || !u.port) throw new Error()
    } catch {
      return { ok: false, error: "Proxy address should look like 1.2.3.4:443 or http://host:port" }
    }
    out.proxy_server = server
  }

  if (creating || body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : ""
    // Name is optional — fall back to the proxy's host:port.
    out.name = name || (out.proxy_server ?? "").replace(/^[a-z]+:\/\//i, "")
    if (!out.name) return { ok: false, error: "Give the IP a name" }
  }

  const tz = optText(body.timezone)
  if (tz && !isTimezone(tz)) return { ok: false, error: `"${tz}" isn't a timezone (use e.g. America/Denver)` }
  out.timezone = tz
  out.proxy_username = optText(body.proxy_username)
  out.proxy_password = optText(body.proxy_password)
  out.notes = optText(body.notes)
  return { ok: true, data: out }
}

// [1, "2", 3] → [1, 2, 3]; anything else → undefined (leave hooks alone).
export function parseIdList(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined
  return Array.from(new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0)))
}
