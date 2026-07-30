"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import { Plus, Pencil, Trash2, Globe2, Search, X } from "lucide-react"
import ProfileCard, { type Profile, type AccountView, type ProjectRef } from "@/components/ProfileCard"
import ProfileModal, { type EditProfile } from "@/components/ProfileModal"
import AccountModal, { type EditAccount } from "@/components/AccountModal"
import CookiesModal from "@/components/CookiesModal"
import ConfirmModal from "@/components/ConfirmModal"
import ProjectModal, { type EditProject } from "@/components/ProjectModal"
import PlatformIcon from "@/components/PlatformIcon"
import { PLATFORMS, platformLabel } from "@/lib/platforms"

export default function ProfilesPage() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [editingProfile, setEditingProfile] = useState<EditProfile | null | undefined>(undefined) // undefined=closed, null=create, obj=edit
  const [accountModal, setAccountModal] = useState<{ profile: Profile; account: EditAccount | null } | null>(null)
  const [cookiesFor, setCookiesFor] = useState<AccountView | null>(null)
  const [confirming, setConfirming] = useState<{ title: string; body: string; run: () => void } | null>(null)
  // Two independent busy flags: an in-flight account action (launch/stop/delete)
  // must only disable THAT account's card, never its siblings under the same
  // IP — they were previously both keyed off the profile id, which made
  // launching one account visually/functionally freeze every account on that IP.
  const [busyAccountId, setBusyAccountId] = useState<number | null>(null)
  const [busyProfileId, setBusyProfileId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [query, setQuery] = useState("")
  const [platformTab, setPlatformTab] = useState("all")
  const [connError, setConnError] = useState<string | null>(null)
  const [projects, setProjects] = useState<ProjectRef[]>([])
  // "all" | "none" (Unassigned) | "<project id>". Defaults to "all" so nobody
  // opens the dashboard to a filtered view and reads it as missing accounts.
  const [projectFilter, setProjectFilter] = useState("all")
  // undefined=closed, null=create, obj=edit — same convention as editingProfile.
  const [projectModal, setProjectModal] = useState<EditProject | null | undefined>(undefined)

  // Kept in the URL (?project=) so an operator can paste "the view I'm looking
  // at" to a teammate, and a reload doesn't drop it. Read/written via
  // history.replaceState rather than useSearchParams to avoid forcing this
  // client page behind a Suspense boundary.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("project")
    if (fromUrl) setProjectFilter(fromUrl)
  }, [])
  useEffect(() => {
    const url = new URL(window.location.href)
    if (projectFilter === "all") url.searchParams.delete("project")
    else url.searchParams.set("project", projectFilter)
    window.history.replaceState(null, "", url)
  }, [projectFilter])

  const load = useCallback(async () => {
    try {
      const [r, pr] = await Promise.all([
        fetch("/api/profiles", { cache: "no-store" }),
        fetch("/api/projects", { cache: "no-store" }),
      ])
      if (!r.ok) throw new Error(`Server responded ${r.status}`)
      const d = await r.json()
      setProfiles(d.profiles || [])
      // A failed projects fetch shouldn't blank the page — accounts just render
      // without their chips until the next poll succeeds.
      if (pr.ok) setProjects((await pr.json()).projects || [])
      setConnError(null)
    } catch (e) {
      // A failed poll used to fail silently — the page just looked blank or
      // frozen on stale data with no indication why. Surface it instead.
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

  const flash = (msg: string) => { setError(msg); setTimeout(() => setError(null), 3500) }

  async function launchAccount(accountId: number) {
    setBusyAccountId(accountId)
    const r = await fetch(`/api/accounts/${accountId}/launch`, { method: "POST" })
    if (!r.ok) flash((await r.json()).error || "Launch failed")
    setBusyAccountId(null); load()
  }
  async function stopAccount(accountId: number) {
    setBusyAccountId(accountId)
    const r = await fetch(`/api/accounts/${accountId}/stop`, { method: "POST" })
    if (!r.ok) flash((await r.json()).error || "Stop failed")
    setBusyAccountId(null); load()
  }
  function confirmDeleteAccount(a: AccountView) {
    setConfirming({
      title: `Delete @${a.username}?`,
      body: `This removes the ${platformLabel(a.platform)} account and its saved session from this IP. This can't be undone.`,
      run: async () => {
        setBusyAccountId(a.id)
        await fetch(`/api/accounts/${a.id}`, { method: "DELETE" })
        setBusyAccountId(null); load()
      },
    })
  }
  function confirmDeleteProfile(p: Profile) {
    const n = p.accounts?.length || 0
    setConfirming({
      title: `Delete ${p.name}?`,
      body: n > 0
        ? `This removes the IP and its ${n} linked account${n === 1 ? "" : "s"}, including their saved sessions. This can't be undone.`
        : "This removes the IP. This can't be undone.",
      run: async () => {
        setBusyProfileId(p.id)
        await fetch(`/api/profiles/${p.id}`, { method: "DELETE" })
        setBusyProfileId(null); load()
      },
    })
  }
  function confirmDeleteProject(pr: ProjectRef) {
    const n = projectCounts[String(pr.id)] || 0
    setConfirming({
      title: `Delete project "${pr.name}"?`,
      body: n > 0
        ? `This removes the project label only. ${n} account${n === 1 ? "" : "s"} currently filed under it will fall back to Unassigned — nothing about the accounts themselves changes.`
        : "This removes the project. This can't be undone.",
      run: async () => {
        await fetch(`/api/projects/${pr.id}`, { method: "DELETE" })
        if (projectFilter === String(pr.id)) setProjectFilter("all")
        load()
      },
    })
  }

  const totalAccounts = profiles.reduce((n, p) => n + (p.accounts?.length || 0), 0)
  const running = profiles.reduce((n, p) => n + (p.accounts?.filter((a) => a.running).length || 0), 0)

  const platformCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const p of profiles) for (const a of p.accounts) counts[a.platform] = (counts[a.platform] || 0) + 1
    return counts
  }, [profiles])

  const projectsById = useMemo(() => {
    const map: Record<number, ProjectRef> = {}
    for (const pr of projects) map[pr.id] = pr
    return map
  }, [projects])

  const projectCounts = useMemo(() => {
    const counts: Record<string, number> = { none: 0 }
    for (const p of profiles) {
      for (const a of p.accounts) {
        const key = a.project_id == null ? "none" : String(a.project_id)
        counts[key] = (counts[key] || 0) + 1
      }
    }
    return counts
  }, [profiles])

  const isFiltering = query.trim().length > 0 || platformTab !== "all" || projectFilter !== "all"

  const visibleProfiles = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = profiles.map((p) => {
      let accounts = platformTab === "all" ? p.accounts : p.accounts.filter((a) => a.platform === platformTab)
      if (projectFilter !== "all") {
        accounts = accounts.filter((a) =>
          projectFilter === "none" ? a.project_id == null : String(a.project_id) === projectFilter,
        )
      }
      if (q) {
        const profileMatches = p.name.toLowerCase().includes(q) || (p.niche || "").toLowerCase().includes(q)
        if (!profileMatches) accounts = accounts.filter((a) => a.username.toLowerCase().includes(q) || platformLabel(a.platform).toLowerCase().includes(q))
      }
      return { ...p, accounts }
    })
    // Only hide empty-after-filter profiles while actively searching/filtering —
    // otherwise an IP with zero accounts (e.g. right after its last account
    // was deleted) would vanish entirely, with no way to add a new one to it.
    return isFiltering ? filtered.filter((p) => p.accounts.length > 0) : filtered
  }, [profiles, query, platformTab, projectFilter, isFiltering])

  return (
    <div className="content">
      <header className="topbar">
        <div>
          <div className="eyebrow">Identities</div>
          <h1>IPs <em>and accounts</em></h1>
          <p className="subtitle">Each IP is one identity — a proxy plus a fingerprint. Accounts run on top of it, grouped by project.</p>
        </div>
        <button className="btn primary cta" onClick={() => setEditingProfile(null)}>
          <Plus size={16} /> New IP
        </button>
      </header>

      {connError && <div className="conn-banner">{connError}</div>}

      {loaded && profiles.length > 0 && (
        <>
          <div className="stat-row">
            <div className="stat"><b>{profiles.length}</b><span>{profiles.length === 1 ? "IP" : "IPs"}</span></div>
            <div className="stat"><b>{totalAccounts}</b><span>{totalAccounts === 1 ? "Account" : "Accounts"}</span></div>
            <div className="stat running"><b>{running}</b><span>Running</span></div>
            <div className="search-box">
              <Search size={14} className="ic" />
              <input placeholder="Find a handle or IP" value={query} onChange={(e) => setQuery(e.target.value)} />
              {query && <X size={14} className="clear" onClick={() => setQuery("")} />}
            </div>
          </div>

          <div className="filter-rows">
            <div className="filter-row">
              <span className="filter-label">Project</span>
              <div className="project-controls">
                <select
                  className="project-select"
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  title="Filter by project"
                >
                  <option value="all">All projects ({totalAccounts})</option>
                  {projects.map((pr) => (
                    <option key={pr.id} value={String(pr.id)}>{pr.name} ({projectCounts[String(pr.id)] || 0})</option>
                  ))}
                  <option value="none">Unassigned ({projectCounts.none || 0})</option>
                </select>
                <button className="btn icon sm" title="New project" onClick={() => setProjectModal(null)}><Plus size={16} /></button>
                {projectFilter !== "all" && projectFilter !== "none" && projectsById[Number(projectFilter)] && (
                  <>
                    <button className="btn icon sm" title="Edit project" onClick={() => setProjectModal(projectsById[Number(projectFilter)] as EditProject)}>
                      <Pencil size={16} />
                    </button>
                    <button className="btn icon sm danger" title="Delete project" onClick={() => confirmDeleteProject(projectsById[Number(projectFilter)])}>
                      <Trash2 size={16} />
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="filter-row">
              <span className="filter-label">Platform</span>
              <div className="filter-chips">
                <button className={`tab-btn ${platformTab === "all" ? "active" : ""}`} onClick={() => setPlatformTab("all")}>
                  All <span className="tab-count">{totalAccounts}</span>
                </button>
                {PLATFORMS.map((pl) => (
                  <button key={pl.key} className={`tab-btn ${platformTab === pl.key ? "active" : ""}`} onClick={() => setPlatformTab(pl.key)}>
                    <PlatformIcon platform={pl.key} size={14} /> {pl.label} <span className="tab-count">{platformCounts[pl.key] || 0}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {connError ? null : loaded && profiles.length === 0 ? (
        <div className="empty" style={{ marginTop: 28 }}>
          <Globe2 className="ic" size={30} />
          <h3>No IPs yet</h3>
          <p>An IP is one identity — a stealth fingerprint pinned to a proxy. Add one or more accounts to it once it exists.</p>
          <button className="btn primary cta" onClick={() => setEditingProfile(null)}><Plus size={16} /> Create your first IP</button>
        </div>
      ) : loaded && visibleProfiles.length === 0 ? (
        <div className="empty" style={{ marginTop: 28 }}>
          <Search className="ic" size={30} />
          <h3>Nothing matches</h3>
          <p>No IP or account matches this project, platform or search. Clear a filter to see everything again.</p>
          {(projectFilter !== "all" || platformTab !== "all" || query) && (
            <button className="btn ghost" onClick={() => { setProjectFilter("all"); setPlatformTab("all"); setQuery("") }}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="cluster-list">
          {visibleProfiles.map((p) => (
            <ProfileCard
              key={p.id} p={p}
              busyProfile={busyProfileId === p.id}
              busyAccountId={busyAccountId}
              allAccounts={profiles.find((full) => full.id === p.id)?.accounts ?? p.accounts}
              projectsById={projectsById}
              onLaunchAccount={launchAccount}
              onStopAccount={stopAccount}
              onDeleteAccount={confirmDeleteAccount}
              onEditAccount={(a) => setAccountModal({ profile: p, account: a as EditAccount })}
              onAccountCookies={(a) => setCookiesFor(a)}
              onAddAccount={(pr) => setAccountModal({ profile: pr, account: null })}
              onEditProfile={(pr) => setEditingProfile(pr as EditProfile)}
              onDeleteProfile={confirmDeleteProfile}
            />
          ))}
        </div>
      )}

      {editingProfile !== undefined && (
        <ProfileModal profile={editingProfile} onClose={() => setEditingProfile(undefined)} onSaved={load} />
      )}
      {accountModal && (
        <AccountModal
          profile={accountModal.profile} account={accountModal.account}
          existingAccounts={profiles.find((p) => p.id === accountModal.profile.id)?.accounts ?? []}
          // Filtered to one project, then hit "Add account"? Pre-file it there —
          // this is the whole "work inside a project" flow, no extra screen.
          defaultProjectId={projectFilter !== "all" && projectFilter !== "none" ? Number(projectFilter) : null}
          onClose={() => setAccountModal(null)} onSaved={load}
        />
      )}
      {cookiesFor && (
        <CookiesModal account={cookiesFor} onClose={() => setCookiesFor(null)} onSaved={load} />
      )}
      {projectModal !== undefined && (
        <ProjectModal
          project={projectModal}
          onClose={() => setProjectModal(undefined)}
          onSaved={(id) => { setProjectFilter(String(id)); load() }}
        />
      )}
      {confirming && (
        <ConfirmModal
          title={confirming.title} body={confirming.body}
          onCancel={() => setConfirming(null)}
          onConfirm={() => { confirming.run(); setConfirming(null) }}
        />
      )}
      {error && <div className="toast">{error}</div>}
    </div>
  )
}
