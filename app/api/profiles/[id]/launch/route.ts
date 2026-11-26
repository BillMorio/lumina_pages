import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { getProfile, getIp, logActivity } from "@/lib/engine/store"
import { launchProfile } from "@/lib/engine/manager"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Opens the profile's browser on this computer. The browser checks its IP
// first, then loads Reddit. Refused (409) if the profile is already open
// anywhere — here or on another operator's computer.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  const res = await launchProfile(id, { startUrl: "https://www.reddit.com/", by: user.username })
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 409 })
  const p = await getProfile(id)
  const ip = p?.ip_id ? await getIp(p.ip_id) : undefined
  await logActivity(user.id, "profile.launch", "profile", id, { name: p?.name, username: p?.username, ipName: ip?.name, host: p?.host })
  return NextResponse.json({ ok: true })
}
