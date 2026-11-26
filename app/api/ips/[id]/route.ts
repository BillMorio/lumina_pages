import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { getIp, updateIp, deleteIp, setIpProfiles, listProfiles, logActivity } from "@/lib/engine/store"
import { runningIds } from "@/lib/engine/manager"
import { parseIpBody, parseIdList } from "@/lib/engine/validate"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  if (!(await getIp(id))) return NextResponse.json({ error: "not found" }, { status: 404 })
  const body = await req.json().catch(() => ({}))
  const parsed = parseIpBody(body, false)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

  // Nothing touching a live browser: not its proxy settings, and not which
  // profiles are hooked (adding a running profile here, or removing one).
  const profileIds = parseIdList(body.profile_ids)
  const live = new Set(await runningIds())
  const profiles = await listProfiles()
  const busy = profiles.filter((p) => live.has(p.id) && (p.ip_id === id || profileIds?.includes(p.id)))
  if (busy.length) {
    return NextResponse.json({ error: `Stop ${busy.map((p) => `"${p.name}"`).join(", ")} before editing this IP` }, { status: 409 })
  }

  const ip = await updateIp(id, parsed.data)
  if (profileIds !== undefined) await setIpProfiles(id, profileIds)
  await logActivity(user.id, "ip.update", "ip", id, { name: ip?.name })
  return NextResponse.json({ ip })
}

// Deleting an IP never deletes profiles — they're just unhooked, and won't
// start again until they're given another IP.
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  const ip = await getIp(id)
  if (!ip) return NextResponse.json({ error: "not found" }, { status: 404 })
  const live = new Set(await runningIds())
  const onIt = (await listProfiles()).filter((p) => p.ip_id === id)
  const busy = onIt.filter((p) => live.has(p.id))
  if (busy.length) {
    return NextResponse.json({ error: `Stop ${busy.map((p) => `"${p.name}"`).join(", ")} before deleting this IP` }, { status: 409 })
  }
  await deleteIp(id)
  await logActivity(user.id, "ip.delete", "ip", id, { name: ip.name, unhooked: onIt.length })
  return NextResponse.json({ ok: true })
}
