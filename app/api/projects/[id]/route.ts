import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { getProject, updateProject, deleteProject, findProjectByName, projectAccountCounts, logActivity } from "@/lib/engine/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const project = await getProject(Number(params.id))
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 })
  return NextResponse.json({ project })
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  const body = await req.json().catch(() => ({}))

  if (typeof body?.name === "string") {
    const name = body.name.trim()
    if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 })
    const clash = await findProjectByName(name)
    if (clash && clash.id !== id) {
      return NextResponse.json({ error: `A project called "${clash.name}" already exists` }, { status: 409 })
    }
    body.name = name
  }

  const updated = await updateProject(id, { name: body.name, color: body.color, notes: body.notes })
  if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 })
  await logActivity(user.id, "project.update", "project", id, { name: updated.name })
  return NextResponse.json({ project: updated })
}

// Deletes the project label only — its accounts fall back to Unassigned. The
// response reports how many were detached so the UI can say so plainly.
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const id = Number(params.id)
  const project = await getProject(id)
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 })

  const detached = (await projectAccountCounts())[String(id)] ?? 0
  await deleteProject(id)
  await logActivity(user.id, "project.delete", "project", id, { name: project.name, detachedAccounts: detached })
  return NextResponse.json({ ok: true, detached })
}
