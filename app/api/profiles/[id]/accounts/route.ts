import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { getProfile, createAccount, countAccountsForPlatform, getProject, logActivity } from "@/lib/engine/store"
import { MAX_ACCOUNTS_PER_PLATFORM, platformLabel } from "@/lib/platforms"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const profileId = Number(params.id)
  if (!(await getProfile(profileId))) return NextResponse.json({ error: "profile not found" }, { status: 404 })
  const body = await req.json().catch(() => ({}))
  if (!body?.username || typeof body.username !== "string") {
    return NextResponse.json({ error: "username is required" }, { status: 400 })
  }
  if (!body?.platform || typeof body.platform !== "string") {
    return NextResponse.json({ error: "platform is required" }, { status: 400 })
  }
  if ((await countAccountsForPlatform(profileId, body.platform)) >= MAX_ACCOUNTS_PER_PLATFORM) {
    return NextResponse.json(
      { error: `Max ${MAX_ACCOUNTS_PER_PLATFORM} ${platformLabel(body.platform)} accounts on one IP` },
      { status: 400 },
    )
  }
  // "" / null / absent all mean Unassigned; a supplied id must actually exist,
  // or a typo'd id would silently produce an account filed under nothing.
  let projectId: number | null = null
  if (body.project_id !== undefined && body.project_id !== null && body.project_id !== "") {
    projectId = Number(body.project_id)
    if (!Number.isInteger(projectId) || !(await getProject(projectId))) {
      return NextResponse.json({ error: "project not found" }, { status: 400 })
    }
  }

  const account = await createAccount(profileId, {
    platform: body.platform,
    username: body.username.trim(),
    project_id: projectId,
    password: body.password ?? null,
    email: body.email ?? null,
    twofa: body.twofa ?? null,
    notes: body.notes ?? null,
  })
  await logActivity(user.id, "account.create", "account", account.id, { username: account.username, platform: account.platform })
  return NextResponse.json({ account }, { status: 201 })
}
