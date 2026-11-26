import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { getProfile, updateProfile, deleteProfile, logActivity } from "@/lib/engine/store"
import { generateDevice, FINGERPRINTS } from "@/lib/engine/fingerprints"
import { isRunning, stopProfile, HOST } from "@/lib/engine/manager"
import { parseProfileBody } from "@/lib/engine/validate"
import { profileView } from "@/lib/engine/views"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const p = await profileView(Number(params.id))
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 })
  return NextResponse.json({ profile: p })
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  const current = await getProfile(id)
  if (!current) return NextResponse.json({ error: "not found" }, { status: 404 })
  if (await isRunning(id)) {
    const where = current.host && current.host !== HOST
      ? `It's open on ${current.host}${current.last_used_by ? ` by ${current.last_used_by}` : ""} — it can be edited once they close it`
      : "Stop the profile before editing it"
    return NextResponse.json({ error: where }, { status: 409 })
  }

  const body = await req.json().catch(() => ({}))
  const parsed = await parseProfileBody(body, false)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const patch: Parameters<typeof updateProfile>[1] = { ...parsed.data }

  // A new device only on purpose: when asked, or when switching between
  // Windows and Mac (a Mac can't keep a GeForce card).
  const preset = parsed.data.fingerprint_preset ?? current.fingerprint_preset
  const osChanged = FINGERPRINTS[preset]?.platform !== FINGERPRINTS[current.fingerprint_preset]?.platform
  if (body.regenerate_device === true || osChanged) patch.fingerprint_json = JSON.stringify(generateDevice(preset))

  const updated = await updateProfile(id, patch)
  if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 })
  await logActivity(user.id, "profile.update", "profile", id, {
    name: updated.name, username: updated.username, newDevice: !!patch.fingerprint_json || undefined,
  })
  return NextResponse.json({ profile: await profileView(id) })
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  const p = await getProfile(id)
  if (await isRunning(id)) {
    // Only the computer it's open on can close it — never delete a profile
    // out from under someone else's open browser.
    const stopped = await stopProfile(id)
    if (!stopped.ok) return NextResponse.json({ error: stopped.error }, { status: 409 })
  }
  const ok = await deleteProfile(id)
  if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 })
  await logActivity(user.id, "profile.delete", "profile", id, { name: p?.name, username: p?.username })
  return NextResponse.json({ ok: true })
}
