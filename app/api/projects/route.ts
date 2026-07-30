import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { listProjects, createProject, findProjectByName, projectAccountCounts, logActivity } from "@/lib/engine/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const [projects, counts] = await Promise.all([listProjects(), projectAccountCounts()])
  return NextResponse.json({ projects, counts })
}

export async function POST(req: Request) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const name = typeof body?.name === "string" ? body.name.trim() : ""
  if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 })

  // Checked here as well as by the unique index, so the inline-create in
  // AccountModal gets a readable message instead of a raw constraint error.
  const clash = await findProjectByName(name)
  if (clash) return NextResponse.json({ error: `A project called "${clash.name}" already exists` }, { status: 409 })

  const project = await createProject({ name, color: body.color, notes: body.notes ?? null })
  await logActivity(user.id, "project.create", "project", project.id, { name: project.name })
  return NextResponse.json({ project }, { status: 201 })
}
