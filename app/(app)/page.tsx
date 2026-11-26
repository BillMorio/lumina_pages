"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import Link from "next/link"
import { Plus, Pencil, Trash2, Search, X, UserRound } from "lucide-react"
import ProfileCard from "@/components/ProfileCard"
import ProfileModal from "@/components/ProfileModal"
import CookiesModal from "@/components/CookiesModal"
import ConfirmModal from "@/components/ConfirmModal"
import ProjectModal, { type EditProject } from "@/components/ProjectModal"
import { type ProfileView, type IpView, type ProjectRef } from "@/components/types"

export default function ProfilesPage() {
  const [profiles, setProfiles] = useState<ProfileView[]>([])
  const [ips, setIps] = useState<IpView[]>([])
  const [projects, setProjects] = useState<ProjectRef[]>([])
  const [editing, setEditing] = useState<ProfileView | null | undefined>(undefined) // undefined=closed, null=create
  const [cookiesFor, setCookiesFor] = useState<ProfileView | null>(null)
  const [confirming, setConfirming] = useState<{ title: string; body: string; run: () => void } | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [connError, setConnError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  // "all" | "none" (Unassigned) | "<project id>"
  const [projectFilter, setProjectFilter] = useState("all")
  // "all" | "none" (no IP) | "<ip id>"
  const [ipFilter, setIpFilter] = useState("all")
  const [projectModal, setProjectModal] = useState<EditProject | null | undefined>(undefined)

  // Filters live in the URL so a view can be shared and survives a reload.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    if (sp.get("project")) setProjectFilter(sp.get("project")!)
    if (sp.get("ip")) setIpFilter(sp.get("ip")!)
  }, [])
  useEffect(() => {
    const url = new URL(window.location.href)
    if (projectFilter === "all") url.searchParams.delete("project")
    else url.searchParams.set("project", projectFilter)
    if (ipFilter === "all") url.searchParams.delete("ip")
    else url.searchParams.set("ip", ipFilter)
    window.history.replaceState(null, "", url)
  }, [projectFilter, ipFilter])

  const load = useCallback(async () => {
    try {
      const [r, ir, pr] = await Promise.all([
        fetch("/api/profiles", { cache: "no-store" }),
        fetch("/api/ips", { cache: "no-store" }),
        fetch("/api/projects", { cache: "no-store" }),
      ])
      if (!r.ok) throw new Error(`Server responded ${r.status}`)
      setProfiles((await r.json()).profiles || [])
      if (ir.ok) setIps((await ir.json()).ips || [])
      if (pr.ok) setProjects((await pr.json()).projects || [])
      setConnError(null)
    } catch {
      setConnError("Can't reach the server or database right now. Check your internet connection, and check this app's Terminal window for errors.")
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 3000)
    return () => clearInterval(t)
  }, [load])

  const flash = (msg: string) => { setError(msg); setTimeout(() => setError(null), 4500) }
  const say = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(null), 6000) }

  async function launch(p: ProfileView) {
    setBusyId(p.id)
    const r = await fetch(`/api/profiles/${p.id}/launch`, { method: "POST" })
    if (!r.ok) flash((await r.json().catch(() => ({}))).error || "Launch failed")
    else say(`${p.name} is opening. It checks its IP (${p.ip?.name}) first, then loads Reddit.`)
    setBusyId(null); load()
  }
  async function check(p: ProfileView) {
    setBusyId(p.id)
    const r = await fetch(`/api/profiles/${p.id}/check`, { method: "POST" })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) flash(d.error || "Check failed")
    else say(`u/${p.username}: ${d.detail}`)
    setBusyId(null); load()
  }
  async function stop(p: ProfileView) {
    setBusyId(p.id)
    const r = await fetch(`/api/profiles/${p.id}/stop`, { method: "POST" })
    if (!r.ok) flash((await r.json().catch(() => ({}))).error || "Stop failed")
    setBusyId(null); load()
  }
  function confirmDelete(p: ProfileView) {
    setConfirming({
      title: `Delete ${p.name}?`,
      body: `This removes the profile, its device and its saved browser data${p.username ? ` (u/${p.username}'s login on this app)` : ""}. It does not delete anything on Reddit, and the IP stays. This can't be undone.`,
      run: async () => {
        setBusyId(p.id)
        await fetch(`/api/profiles/${p.id}`, { method: "DELETE" })
        setBusyId(null); load()
      },
    })
  }
  function confirmDeleteProject(pr: ProjectRef) {
    const n = projectCounts[String(pr.id)] || 0
    setConfirming({
      title: `Delete project "${pr.name}"?`,
      body: n > 0
        ? `This removes the project label only. ${n} profile${n === 1 ? "" : "s"} filed under it will fall back to Unassigned.`
        : "This removes the project. This can't be undone.",
      run: async () => {
        await fetch(`/api/projects/${pr.id}`, { method: "DELETE" })
        if (projectFilter === String(pr.id)) setProjectFilter("all")
        load()
      },
    })
  }

  const projectsById = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p])) as Record<number, ProjectRef>, [projects])

  const projectCounts = useMemo(() => {
    const c: Record<string, number> = { none: 0 }
    for (const p of profiles) {
      const k = p.project_id == null ? "none" : String(p.project_id)
      c[k] = (c[k] || 0) + 1
    }
    return c
  }, [profiles])

  // Other profiles on the same IP, for the "shares its IP" warning.
  const sharedWith = useMemo(() => {
    const byIp = new Map<number, ProfileView[]>()
    for (const p of profiles) if (p.ip_id != null) byIp.set(p.ip_id, [...(byIp.get(p.ip_id) ?? []), p])
    const out: Record<number, string[]> = {}
    for (const p of profiles) out[p.id] = p.ip_id != null ? (byIp.get(p.ip_id) ?? []).filter((x) => x.id !== p.id).map((x) => x.name) : []
    return out
  }, [profiles])

  const running = profiles.filter((p) => p.running).length
  const elsewhere = profiles.filter((p) => p.running && !p.onThisComputer).length
  const noIp = profiles.filter((p) => !p.ip).length
  const flagged = profiles.filter((p) => p.username && p.reddit_status && p.reddit_status !== "active" && p.reddit_status !== "blocked").length

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\/?[ur]\//, "")
    return profiles.filter((p) => {
      if (projectFilter !== "all" && (projectFilter === "none" ? p.project_id != null : String(p.project_id) !== projectFilter)) return false
      if (ipFilter !== "all" && (ipFilter === "none" ? p.ip_id != null : String(p.ip_id) !== ipFilter)) return false
      if (!q) return true
      return [p.name, p.username, p.subreddits, p.notes, p.ip?.name, p.ip?.proxy_server]
        .some((v) => (v || "").toLowerCase().includes(q))
    })
  }, [profiles, query, projectFilter, ipFilter])

  return (
    <div className="content">
      <header className="topbar">
        <div>
          <div className="eyebrow">Reddit identities</div>
          <h1>Your <em>profiles</em></h1>
          <p className="subtitle">Each profile is its own browser and its own device, hooked to an IP. Warm up and run its Reddit account from the same browser, every time — one computer at a time.</p>
        </div>
        <button className="btn primary cta" onClick={() => setEditing(null)}>
          <Plus size={16} /> New profile
        </button>
      </header>

      {connError && <div className="conn-banner">{connError}</div>}

      {loaded && profiles.length > 0 && (
        <>
          <div className="stat-row">
            <div className="stat"><b>{profiles.length}</b><span>{profiles.length === 1 ? "Profile" : "Profiles"}</span></div>
            <div className="stat running"><b>{running}</b><span>Running</span></div>
            {elsewhere > 0 && <div className="stat" title="Open on other computers — locked here until they close them"><b>{elsewhere}</b><span>In use elsewhere</span></div>}
            {noIp > 0 && <div className="stat flagged" title="Profiles that can't start until they get an IP"><b>{noIp}</b><span>No IP</span></div>}
            {flagged > 0 && <div className="stat flagged"><b>{flagged}</b><span>Flagged</span></div>}
            <div className="search-box">
              <Search size={14} className="ic" />
              <input placeholder="Find a profile, u/user, r/subreddit or IP" value={query} onChange={(e) => setQuery(e.target.value)} />
              {query && <X size={14} className="clear" onClick={() => setQuery("")} />}
            </div>
          </div>

          <div className="filter-rows">
            <div className="filter-row">
              <span className="filter-label">Project</span>
              <div className="project-controls">
                <select className="project-select" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
                  <option value="all">All projects ({profiles.length})</option>
                  {projects.map((pr) => <option key={pr.id} value={String(pr.id)}>{pr.name} ({projectCounts[String(pr.id)] || 0})</option>)}
                  <option value="none">Unassigned ({projectCounts.none || 0})</option>
                </select>
                <button className="btn icon sm" title="New project" onClick={() => setProjectModal(null)}><Plus size={16} /></button>
                {projectFilter !== "all" && projectFilter !== "none" && projectsById[Number(projectFilter)] && (
                  <>
                    <button className="btn icon sm" title="Edit project" onClick={() => setProjectModal(projectsById[Number(projectFilter)] as EditProject)}><Pencil size={16} /></button>
                    <button className="btn icon sm danger" title="Delete project" onClick={() => confirmDeleteProject(projectsById[Number(projectFilter)])}><Trash2 size={16} /></button>
                  </>
                )}
              </div>
              <span className="filter-label" style={{ marginLeft: 18 }}>IP</span>
              <select className="project-select" value={ipFilter} onChange={(e) => setIpFilter(e.target.value)}>
                <option value="all">All IPs</option>
                {ips.map((ip) => <option key={ip.id} value={String(ip.id)}>{ip.name} ({ip.profiles.length})</option>)}
                <option value="none">No IP ({noIp})</option>
              </select>
            </div>
          </div>
        </>
      )}

      {connError ? null : loaded && profiles.length === 0 ? (
        <div className="empty" style={{ marginTop: 28 }}>
          <UserRound className="ic" size={30} />
          <h3>No profiles yet</h3>
          <p>A profile is one browser with its own device. Create one, hook it to an IP, then sign up or log in to Reddit in it.{ips.length === 0 && <> You&rsquo;ll need an IP first — <Link href="/ips">add one on the IPs page</Link>.</>}</p>
          <button className="btn primary cta" onClick={() => setEditing(null)}><Plus size={16} /> Create your first profile</button>
        </div>
      ) : loaded && visible.length === 0 ? (
        <div className="empty" style={{ marginTop: 28 }}>
          <Search className="ic" size={30} />
          <h3>Nothing matches</h3>
          <p>No profile matches this search or filter.</p>
          <button className="btn ghost" onClick={() => { setProjectFilter("all"); setIpFilter("all"); setQuery("") }}>Clear filters</button>
        </div>
      ) : (
        <div className="acct-grid rd profile-grid">
          {visible.map((p) => (
            <ProfileCard
              key={p.id} p={p} busy={busyId === p.id}
              project={p.project_id != null ? projectsById[p.project_id] : undefined}
              sharedWith={sharedWith[p.id] ?? []}
              onLaunch={() => launch(p)}
              onCheck={() => check(p)}
              onStop={() => stop(p)}
              onDelete={() => confirmDelete(p)}
              onEdit={() => setEditing(p)}
              onCookies={() => setCookiesFor(p)}
            />
          ))}
        </div>
      )}

      {editing !== undefined && (
        <ProfileModal
          profile={editing} ips={ips}
          defaultProjectId={projectFilter !== "all" && projectFilter !== "none" ? Number(projectFilter) : null}
          onClose={() => setEditing(undefined)} onSaved={load}
        />
      )}
      {cookiesFor && <CookiesModal profile={cookiesFor} onClose={() => setCookiesFor(null)} onSaved={load} />}
      {projectModal !== undefined && (
        <ProjectModal project={projectModal} onClose={() => setProjectModal(undefined)} onSaved={(id) => { setProjectFilter(String(id)); load() }} />
      )}
      {confirming && (
        <ConfirmModal
          title={confirming.title} body={confirming.body}
          onCancel={() => setConfirming(null)}
          onConfirm={() => { confirming.run(); setConfirming(null) }}
        />
      )}
      {error && <div className="toast">{error}</div>}
      {!error && notice && <div className="toast info">{notice}</div>}
    </div>
  )
}
