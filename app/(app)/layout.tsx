import { redirect } from "next/navigation"
import { currentUser } from "@/lib/engine/auth"
import { listProfiles, listIps } from "@/lib/engine/store"
import Sidebar from "@/components/Sidebar"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  if (!user) redirect("/login")
  const [profiles, ips] = await Promise.all([listProfiles(), listIps()])

  return (
    <div className="shell">
      <Sidebar user={user} profileCount={profiles.length} ipCount={ips.length} />
      <main className="main">{children}</main>
    </div>
  )
}
