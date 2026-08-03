// Per-account session cookies. Lets you import a warmed account's session
// (paste the cookies from DevTools, or a { name: value } map like the burner
// cookies.json) so an account launches ALREADY logged in. An account has one
// fixed platform, so there's exactly one cookie snapshot per account. Stored
// in the shared DB (accounts.cookies_json), NOT a local file — every operator's
// machine sees the same imported session for an account; normalized to
// Playwright cookies (re-domained to the platform) at launch time.

import { getAccount, setAccountCookies, clearAccountCookies } from "./store"

export type PWCookie = {
  name: string; value: string; domain: string; path: string
  secure: boolean; httpOnly: boolean; sameSite: "Lax" | "Strict" | "None"
}

// Which cookie domains a platform's session lives on.
const COOKIE_TARGETS: Record<string, string[]> = {
  instagram: [".instagram.com"],
  facebook: [".facebook.com"],
  tiktok: [".tiktok.com"],
  twitter: [".x.com", ".twitter.com"],
  youtube: [".youtube.com", ".google.com"],
}
const HTTPONLY = new Set(["sessionid", "datr", "xs", "ds_user_id", "sid", "LOGIN_INFO", "HSID", "SSID"])

export async function setCookies(accountId: number, raw: unknown): Promise<void> {
  await setAccountCookies(accountId, raw)
}
export async function getRawCookies(accountId: number): Promise<unknown | null> {
  const account = await getAccount(accountId)
  if (!account?.cookies_json) return null
  try {
    return JSON.parse(account.cookies_json)
  } catch {
    return null
  }
}
export async function deleteCookies(accountId: number): Promise<void> {
  await clearAccountCookies(accountId)
}
export async function hasCookies(accountId: number): Promise<boolean> {
  const account = await getAccount(accountId)
  return !!account?.cookies_json
}

// Accepts either a { name: value } object (burner format) or an array of cookie
// objects (DevTools/EditThisCookie export). Re-domains to the platform's targets.
export function normalizeForPlatform(raw: unknown, platform: string): PWCookie[] {
  const targets = COOKIE_TARGETS[platform] || []
  if (!targets.length) return []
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
  const out: PWCookie[] = []
  for (const domain of targets) {
    for (const { name, value } of pairs) {
      out.push({ name, value, domain, path: "/", secure: true, httpOnly: HTTPONLY.has(name), sameSite: "Lax" })
    }
  }
  return out
}

export async function cookiesForLaunch(accountId: number): Promise<PWCookie[]> {
  const account = await getAccount(accountId)
  if (!account) return []
  const raw = await getRawCookies(accountId)
  return raw ? normalizeForPlatform(raw, account.platform) : []
}
