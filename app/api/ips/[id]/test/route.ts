import { NextResponse } from "next/server"
import { currentUser } from "@/lib/engine/auth"
import { getIp, setIpTest } from "@/lib/engine/store"
import { testProxy } from "@/lib/engine/reddit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Checks the proxy works and which address it exits on (via api.ipify.org),
// and records the result on the IP so its card shows when it was last tested.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: "not authenticated" }, { status: 401 })
  const ip = await getIp(Number(params.id))
  if (!ip) return NextResponse.json({ error: "not found" }, { status: 404 })
  const result = await testProxy({ server: ip.proxy_server, username: ip.proxy_username, password: ip.proxy_password })
  await setIpTest(ip.id, { ok: result.ok, ip: result.egress, detail: result.detail, source: `test · ${user.username}` })
  return NextResponse.json(result)
}
