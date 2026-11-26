import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { getProfile, getIp, logActivity } from "@/lib/engine/store"
import { stopProfile } from "@/lib/engine/manager"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  // last_used_at holds the launch time until this stop — read it first so we
  // can log how long the browser session ran.
  const before = await getProfile(id)
  const ip = before?.ip_id ? await getIp(before.ip_id) : undefined
  const launchedAt = before?.last_used_at ? new Date(before.last_used_at).getTime() : null

  const res = await stopProfile(id)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })

  const durationSeconds = launchedAt ? Math.round((Date.now() - launchedAt) / 1000) : null
  await logActivity(user.id, "profile.stop", "profile", id, {
    name: before?.name, username: before?.username, ipName: ip?.name, durationSeconds,
  })
  return NextResponse.json({ ok: true })
}
