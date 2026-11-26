"use client"

import { useRouter, usePathname } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { Users, Flame, Send, FolderOpen, Calendar, BarChart3, Globe, Settings, ScrollText, LogOut } from "lucide-react"

const NAV = [
  { key: "profiles", label: "Profiles", icon: Users, href: "/" },
  { key: "ips", label: "IPs", icon: Globe, href: "/ips" },
  { key: "activity", label: "Activity", icon: ScrollText, href: "/activity" },
]

const SOON = [
  { key: "warmup", label: "Warm-up", icon: Flame },
  { key: "posting", label: "Posting", icon: Send },
  { key: "content", label: "Content", icon: FolderOpen },
  { key: "schedule", label: "Schedule", icon: Calendar },
  { key: "analytics", label: "Analytics", icon: BarChart3 },
]

function monogram(name: string) {
  return name.slice(0, 2).toUpperCase()
}

export default function Sidebar({ user, profileCount, ipCount }: { user: { id: number; username: string; role: string }; profileCount: number; ipCount: number }) {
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
        <div className="brand-mark"><Image src="/logo.svg" alt="" width={30} height={30} unoptimized /></div>
        <div className="brand-name">
          Lumina Threads
          <small>Reddit accounts</small>
        </div>
      </div>

      <div className="nav-label">Manage</div>
      <nav style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {NAV.map((n) => {
          const active = pathname === n.href
          return (
            <Link key={n.key} href={n.href} className={`nav-item ${active ? "active" : ""}`}>
              <span><n.icon size={16} />{n.label}</span>
              {n.key === "profiles" && <span className="nav-count">{profileCount}</span>}
              {n.key === "ips" && <span className="nav-count">{ipCount}</span>}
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
