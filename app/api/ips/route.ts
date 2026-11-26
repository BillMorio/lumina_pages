import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { createIp, setIpProfiles, listProfiles, logActivity } from "@/lib/engine/store"
import { runningIds } from "@/lib/engine/manager"
import { parseIpBody, parseIdList } from "@/lib/engine/validate"
import { ipViews } from "@/lib/engine/views"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  return NextResponse.json({ ips: await ipViews() })
}

export async function POST(req: Request) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const parsed = parseIpBody(body, true)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

  // Profiles to hook to the new IP. A running profile can't change IP mid-session.
  const profileIds = parseIdList(body.profile_ids) ?? []
  const live = new Set(await runningIds())
  const busy = (await listProfiles()).filter((p) => profileIds.includes(p.id) && live.has(p.id))
  if (busy.length) {
    return NextResponse.json({ error: `Stop ${busy.map((p) => `"${p.name}"`).join(", ")} before moving it to another IP` }, { status: 409 })
  }

  const ip = await createIp({ ...parsed.data, name: parsed.data.name!, proxy_server: parsed.data.proxy_server! })
  if (profileIds.length) await setIpProfiles(ip.id, profileIds)
  await logActivity(user.id, "ip.create", "ip", ip.id, { name: ip.name, profiles: profileIds.length })
  return NextResponse.json({ ip }, { status: 201 })
}
