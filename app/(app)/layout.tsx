import { redirect } from "next/navigation"
import { currentUser } from "@/lib/engine/auth"
import { listAllAccounts } from "@/lib/engine/store"
import Sidebar from "@/components/Sidebar"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  if (!user) redirect("/login")
  const accounts = await listAllAccounts()

  return (
    <div className="shell">
      <Sidebar user={user} accountCount={accounts.length} />
      <main className="main">{children}</main>
    </div>
  )
}
