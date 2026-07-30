"use client"

import { Play, Square, Trash2, Pencil, KeyRound, Plus, AlertTriangle, EyeOff } from "lucide-react"
import PlatformIcon from "./PlatformIcon"
import { PLATFORMS, MAX_ACCOUNTS_PER_PLATFORM } from "@/lib/platforms"

export type ProjectRef = { id: number; name: string; color: string }

export type AccountView = {
  id: number
  profile_id: number
  project_id?: number | null
  platform: string
  username: string
  password?: string | null
  email?: string | null
  twofa?: string | null
  notes?: string | null
  status: string
  last_used_at: string | null
  running: boolean
  hasCookies: boolean
}

export type Profile = {
  id: number
  name: string
  niche: string | null
  fingerprint_preset: string
  proxy_server: string | null
  proxy_username?: string | null
  proxy_password?: string | null
  timezone_override: string | null
  accounts: AccountView[]
}

function monogram(name: string) {
  const parts = name.replace(/[_.-]+/g, " ").trim().split(/\s+/)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || name.slice(0, 2).toUpperCase()
}
// A short mono identifier for the IP's header, e.g. "DC-01" — purely
// decorative/scannable, derived from the name + id rather than stored.
function profileCode(name: string, id: number) {
  const letters = name.replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase() || "IP"
  return `${letters}-${String(id).padStart(2, "0")}`
}
function timeAgo(iso: string | null) {
  if (!iso) return "never"
  // last_used_at is a full ISO string (…T…Z); created_at is SQLite "YYYY-MM-DD HH:MM:SS" (UTC).
  const norm = iso.includes("T") ? iso : iso.replace(" ", "T") + "Z"
  const t = new Date(norm).getTime()
  if (Number.isNaN(t)) return "—"
  const d = (Date.now() - t) / 1000
  if (d < 45) return "just now"
  if (d < 3600) return `${Math.floor(d / 60)}m ago`
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`
  return `${Math.floor(d / 86400)}d ago`
}

export default function ProfileCard({
  p, busyProfile, busyAccountId, allAccounts, projectsById, onLaunchAccount, onStopAccount, onDeleteAccount, onEditAccount, onAccountCookies, onAddAccount, onEditProfile, onDeleteProfile,
}: {
  p: Profile
  // Profile-level actions (edit/delete THIS IP) only disable the IP's own
  // buttons. Account-level actions (launch/stop/delete/edit ONE account) only
  // disable that one account's card — busyAccountId is compared per-card
  // below, so launching one account never freezes its siblings on the same IP.
  busyProfile: boolean
  busyAccountId: number | null
  // p.accounts is what the active filter left visible; allAccounts is every
  // account on this profile. Counts, capacity and the shared-IP/cross-project
  // warnings all read from allAccounts — a filter must never make this IP
  // look emptier or safer than it is.
  allAccounts?: AccountView[]
  projectsById?: Record<number, ProjectRef>
  onLaunchAccount: (accountId: number) => void
  onStopAccount: (accountId: number) => void
  onDeleteAccount: (a: AccountView) => void
  onEditAccount: (a: AccountView) => void
  onAccountCookies: (a: AccountView) => void
  onAddAccount: (p: Profile) => void
  onEditProfile: (p: Profile) => void
  onDeleteProfile: (p: Profile) => void
}) {
  const accounts = p.accounts ?? []
  const everyAccount = allAccounts ?? accounts
  const runningCount = everyAccount.filter((a) => a.running).length
  const hiddenCount = Math.max(0, everyAccount.length - accounts.length)
  const groups = PLATFORMS.map((pl) => ({
    platform: pl,
    accounts: accounts.filter((a) => a.platform === pl.key),
    // The x/3 cap is per (profile, platform) and counts every account on the
    // IP, filtered or not — showing a filtered 1/3 would invite someone to add
    // a fourth login to a platform that's already full.
    total: everyAccount.filter((a) => a.platform === pl.key).length,
  })).filter((g) => g.accounts.length > 0)
  const platformsInUse = PLATFORMS.filter((pl) => everyAccount.some((a) => a.platform === pl.key))
  const atFullCapacity = platformsInUse.length === PLATFORMS.length
    && platformsInUse.every((pl) => everyAccount.filter((a) => a.platform === pl.key).length >= MAX_ACCOUNTS_PER_PLATFORM)

  // Two different clients riding one IP is exactly the association platforms
  // look for. Unassigned accounts aren't a second project, so they don't count.
  const projectsOnThisIp = Array.from(
    new Set(everyAccount.map((a) => a.project_id).filter((id): id is number => id != null)),
  )
  const crossProject = projectsOnThisIp.length > 1
  const crossProjectNames = projectsOnThisIp.map((id) => projectsById?.[id]?.name ?? `#${id}`)
  const code = profileCode(p.name, p.id)
  const hasNoAccountsAtAll = everyAccount.length === 0

  return (
    <section className="cluster">
      <div className="cluster-head">
        <div className="avatar cluster-avatar">{monogram(p.name)}</div>
        <div className="cluster-id">
          <div className="cluster-name-row">
            <h2 className="cluster-name">{p.name}</h2>
            <span className="cluster-code">{code}</span>
          </div>
          <div className={`cluster-meta ${p.proxy_server ? "" : "warn"}`}>
            {p.proxy_server ? p.proxy_server.replace(/^https?:\/\//, "") : "home IP (no proxy)"} · {p.fingerprint_preset}
            {p.timezone_override ? ` · ${p.timezone_override.split("/").pop()}` : ""}
            {p.niche && <span className="cluster-niche"> · {p.niche}</span>}
          </div>
        </div>
        <div className="spacer" />
        {crossProject && (
          <span
            className="cluster-warn danger"
            title={`This IP carries accounts for ${crossProjectNames.length} different projects (${crossProjectNames.join(", ")}). Platforms can associate accounts that share an IP — that links these clients to each other. Move one project onto its own IP.`}
          >
            <AlertTriangle size={12} /> {crossProjectNames.length} projects on 1 IP
          </span>
        )}
        {!crossProject && everyAccount.length > 1 && (
          <span className="cluster-warn" title="Platforms can link accounts that share an IP or fingerprint, even with separate sessions.">
            <AlertTriangle size={12} /> {everyAccount.length} accounts on 1 IP
          </span>
        )}
        <div className="cluster-actions">
          <button className="btn sm" disabled={busyProfile} onClick={() => onEditProfile(p)}>Edit</button>
          <button className="btn sm danger" disabled={busyProfile || runningCount > 0} onClick={() => onDeleteProfile(p)}>Delete</button>
        </div>
      </div>

      <div className="cluster-body">
        {hasNoAccountsAtAll && (
          <div className="empty" style={{ padding: "30px 24px" }}>
            <h3>No accounts on this IP</h3>
            <p>Nothing runs on this proxy yet. Link the first account to put it to work.</p>
            <button className="btn sm" style={{ color: "var(--accent-tint)", background: "var(--accent-fill-10)", borderColor: "var(--accent-border-40)" }} disabled={busyProfile} onClick={() => onAddAccount(p)}>
              <Plus size={13} /> Add account
            </button>
          </div>
        )}
        {groups.map((g) => (
          <div key={g.platform.key}>
            <div className="platform-group-head">
              <span className="pg-label"><PlatformIcon platform={g.platform.key} size={13} />{g.platform.label}</span>
              <span className={`platform-count ${g.total >= MAX_ACCOUNTS_PER_PLATFORM ? "full" : ""}`}>
                {g.total} / {MAX_ACCOUNTS_PER_PLATFORM}
              </span>
              <span className="hairline" />
            </div>
            <div className="acct-grid">
              {g.accounts.map((a) => (
                <AccountCard
                  key={a.id} a={a} busy={busyAccountId === a.id}
                  project={a.project_id != null ? projectsById?.[a.project_id] : undefined}
                  onLaunch={() => onLaunchAccount(a.id)}
                  onStop={() => onStopAccount(a.id)}
                  onDelete={() => onDeleteAccount(a)}
                  onEdit={() => onEditAccount(a)}
                  onCookies={() => onAccountCookies(a)}
                />
              ))}
              {!hasNoAccountsAtAll && g.total < MAX_ACCOUNTS_PER_PLATFORM && (
                <button className="acct-card-add" disabled={busyProfile} onClick={() => onAddAccount(p)}>
                  <Plus size={16} /> Add account
                </button>
              )}
            </div>
          </div>
        ))}
        {!hasNoAccountsAtAll && !atFullCapacity && groups.length === 0 && (
          <button className="acct-card-add" disabled={busyProfile} onClick={() => onAddAccount(p)}>
            <Plus size={16} /> Add account
          </button>
        )}
        {hiddenCount > 0 && (
          <div className="cluster-hidden">
            <EyeOff size={12} /> {hiddenCount} more account{hiddenCount === 1 ? "" : "s"} on this IP hidden by the current filter
          </div>
        )}
      </div>
    </section>
  )
}

function AccountCard({
  a, busy, project, onLaunch, onStop, onDelete, onEdit, onCookies,
}: {
  a: AccountView
  busy: boolean
  project?: ProjectRef
  onLaunch: () => void
  onStop: () => void
  onDelete: () => void
  onEdit: () => void
  onCookies: () => void
}) {
  return (
    <div className="acct-card">
      <div className="acct-card-top">
        <div className="acct-avatar">{monogram(a.username)}</div>
        <div className="acct-card-id">
          <div className="acct-card-user" title={`@${a.username}`}>@{a.username}</div>
          <div className="acct-card-sub">
            <span className="status-line">
              <span className={`dot ${a.running ? "live" : ""}`} />
              {a.running ? "Running" : `Used ${timeAgo(a.last_used_at)}`}
            </span>
            {a.hasCookies && <span className="acct-logged-in status-line" title="Session imported">● Session</span>}
          </div>
        </div>
      </div>
      {project && <span className="project-chip" title={`Project: ${project.name}`}>{project.name}</span>}
      <div className="acct-card-actions">
        {a.running ? (
          <button className="btn danger sm" disabled={busy} onClick={onStop}><Square size={12} /> Stop</button>
        ) : (
          <button className="btn primary sm" disabled={busy} onClick={onLaunch}><Play size={12} /> Launch</button>
        )}
      </div>
      <div className="acct-card-icons">
        <button className="btn icon xs" title="Session / cookies" disabled={busy} onClick={onCookies}><KeyRound size={14} /></button>
        <button className="btn icon xs" title="Edit account" disabled={busy || a.running} onClick={onEdit}><Pencil size={14} /></button>
        <button className="btn icon xs danger" title="Delete account" disabled={busy || a.running} onClick={onDelete}><Trash2 size={14} /></button>
      </div>
    </div>
  )
}
