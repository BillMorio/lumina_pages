import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { createProfile, getIp, logActivity } from "@/lib/engine/store"
import { generateDevice } from "@/lib/engine/fingerprints"
import { parseProfileBody } from "@/lib/engine/validate"
import { profileViews, profileView } from "@/lib/engine/views"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  return NextResponse.json({ profiles: await profileViews() })
}

export async function POST(req: Request) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const parsed = await parseProfileBody(body, true)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const preset = parsed.data.fingerprint_preset ?? "us-win"

  // Every profile is born with its own device, kept for life.
  const created = await createProfile({
    ...parsed.data,
    name: parsed.data.name!,
    fingerprint_preset: preset,
    fingerprint_json: JSON.stringify(generateDevice(preset)),
  })
  const ip = created.ip_id ? await getIp(created.ip_id) : undefined
  await logActivity(user.id, "profile.create", "profile", created.id, { name: created.name, username: created.username, ipName: ip?.name })
  return NextResponse.json({ profile: await profileView(created.id) }, { status: 201 })
}
