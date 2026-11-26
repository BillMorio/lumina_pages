import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { getProfile, getIp, setRedditCheck, logActivity } from "@/lib/engine/store"
import { resolveFingerprint } from "@/lib/engine/fingerprints"
import { checkRedditAccount } from "@/lib/engine/reddit"
import { profileView } from "@/lib/engine/views"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Looks the profile's Reddit account up (public profile JSON) through the
// profile's IP and stores karma / age / shadowban-or-suspended status.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  const p = await getProfile(id)
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 })
  if (!p.username) return NextResponse.json({ error: "Add this profile's Reddit username first" }, { status: 400 })
  const ip = p.ip_id ? await getIp(p.ip_id) : undefined
  if (!ip) return NextResponse.json({ error: "Hook this profile to an IP first — checks never run from your home IP" }, { status: 400 })

  const fp = resolveFingerprint(p.fingerprint_preset)
  try {
    const { detail, ...check } = await checkRedditAccount(
      p.username, { server: ip.proxy_server, username: ip.proxy_username, password: ip.proxy_password }, fp.userAgent,
    )
    await setRedditCheck(id, check)
    await logActivity(user.id, "profile.check", "profile", id, { name: p.name, username: p.username, status: check.reddit_status })
    return NextResponse.json({ profile: await profileView(id), detail })
  } catch (e) {
    return NextResponse.json({ error: `Check failed: ${(e as Error).message}` }, { status: 502 })
  }
}
