// Per-profile session cookies. Lets you import a warmed Reddit account's
// session (paste the cookies from DevTools, or a { name: value } map) so a
// profile launches ALREADY logged in. Stored in the shared DB
// (browser_profiles.cookies_json), so every operator's machine sees the same
// session; normalized to Playwright cookies on .reddit.com at launch time.

import { getProfile, setProfileCookies, clearProfileCookies } from "./store"

export type PWCookie = {
  name: string; value: string; domain: string; path: string
  secure: boolean; httpOnly: boolean; sameSite: "Lax" | "Strict" | "None"
}

// Reddit keeps its login on .reddit.com: `reddit_session` (httpOnly) is the
// session itself, `token_v2` the token the web app uses; `loid`/`edgebucket`
// are device/bucketing cookies worth carrying over too.
const DOMAIN = ".reddit.com"
const HTTPONLY = new Set(["reddit_session", "token_v2"])

export async function setCookies(profileId: number, raw: unknown): Promise<void> {
  await setProfileCookies(profileId, raw)
}
export async function deleteCookies(profileId: number): Promise<void> {
  await clearProfileCookies(profileId)
}
export async function hasCookies(profileId: number): Promise<boolean> {
  return !!(await getProfile(profileId))?.cookies_json
}

// Accepts either a { name: value } object or an array of cookie objects
// (DevTools/EditThisCookie export).
export function normalizeCookies(raw: unknown): PWCookie[] {
  let pairs: { name: string; value: string }[] = []
  if (Array.isArray(raw)) {
    pairs = raw
      .map((c: any) => ({ name: c?.name, value: c?.value != null ? String(c.value) : "" }))
      .filter((c) => c.name)
  } else if (raw && typeof raw === "object") {
    pairs = Object.entries(raw as Record<string, unknown>)
      .filter(([k]) => k !== "_comment")
      .map(([name, value]) => ({ name, value: String(value) }))
  }
  return pairs.map(({ name, value }) => ({
    name, value, domain: DOMAIN, path: "/", secure: true, httpOnly: HTTPONLY.has(name), sameSite: "Lax" as const,
  }))
}

export async function cookiesForLaunch(profileId: number): Promise<PWCookie[]> {
  const p = await getProfile(profileId)
  if (!p?.cookies_json) return []
  try {
    return normalizeCookies(JSON.parse(p.cookies_json))
  } catch {
    return []
  }
}
