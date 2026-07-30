"use client"

import { useRouter, usePathname } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { Users, Flame, Send, FolderOpen, Calendar, BarChart3, Globe, Settings, ScrollText, LogOut } from "lucide-react"

const NAV = [
  { key: "profiles", label: "IPs", icon: Users, href: "/" },
  { key: "activity", label: "Activity", icon: ScrollText, href: "/activity" },
]

const SOON = [
  { key: "warmup", label: "Warm-up", icon: Flame },
  { key: "posting", label: "Posting", icon: Send },
  { key: "content", label: "Content", icon: FolderOpen },
  { key: "schedule", label: "Schedule", icon: Calendar },
  { key: "analytics", label: "Analytics", icon: BarChart3 },
  { key: "proxies", label: "Proxies", icon: Globe },
]

function monogram(name: string) {
  return name.slice(0, 2).toUpperCase()
}

export default function Sidebar({ user, accountCount }: { user: { id: number; username: string; role: string }; accountCount: number }) {
  const router = useRouter()
  const pathname = usePathname()

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" })
    router.push("/login")
    router.refresh()
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark"><Image src="/logo.webp" alt="" width={20} height={20} /></div>
        <div className="brand-name">
          Lumina Pages
          <small>Account manager</small>
        </div>
      </div>

      <div className="nav-label">Manage</div>
      <nav style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {NAV.map((n) => {
          const active = pathname === n.href
          return (
            <Link key={n.key} href={n.href} className={`nav-item ${active ? "active" : ""}`}>
              <span><n.icon size={16} />{n.label}</span>
              {n.key === "profiles" && <span className="nav-count">{accountCount}</span>}
            </Link>
          )
        })}
      </nav>

      <div className="nav-label">Automation</div>
      <nav style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {SOON.map((n) => (
          <div key={n.key} className="nav-item soon">
            <span><n.icon size={16} />{n.label}</span>
            <span className="soon-tag">Soon</span>
          </div>
        ))}
      </nav>

      <div className="spacer" />

      <div className="sidebar-foot">
        <div className="nav-item soon" style={{ marginBottom: 10 }}>
          <span><Settings size={16} />Settings</span>
          <span className="soon-tag">Soon</span>
        </div>
        <div className="sidebar-user">
          <div className="sidebar-user-avatar">{monogram(user.username)}</div>
          <div className="sidebar-user-id">
            <div className="sidebar-user-name">{user.username}</div>
            <div className="sidebar-user-role">{user.role}</div>
          </div>
          <span className="sidebar-version">v0.1</span>
          <button className="btn icon xs" title="Log out" onClick={logout}><LogOut size={14} /></button>
        </div>
      </div>
    </aside>
  )
}
