"use client"

import { useEffect, useState } from "react"
import { Plus, X } from "lucide-react"
import { PLATFORMS, MAX_ACCOUNTS_PER_PLATFORM } from "@/lib/platforms"

export type EditAccount = {
  id: number; profile_id: number; platform: string; username: string
  project_id?: number | null
  password?: string | null; email?: string | null; twofa?: string | null; notes?: string | null
}

type Project = { id: number; name: string; color: string }

// Picked so adjacent projects in the filter stay visually distinct.
const PROJECT_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#a855f7", "#ec4899", "#14b8a6"]

export default function AccountModal({
  profile, account, existingAccounts, defaultProjectId, onClose, onSaved,
}: {
  profile: { id: number; name: string }
  account?: EditAccount | null
  existingAccounts: { platform: string }[]
  // Pre-selected from the page's active project filter — this is what makes
  // "open a project, then start adding accounts to it" work without a separate
  // project-first creation flow.
  defaultProjectId?: number | null
  onClose: () => void
  onSaved: () => void
}) {
  const editing = !!account
  const countByPlatform = (key: string) => existingAccounts.filter((a) => a.platform === key).length
  const firstOpenPlatform = PLATFORMS.find((p) => countByPlatform(p.key) < MAX_ACCOUNTS_PER_PLATFORM)?.key ?? PLATFORMS[0].key
  const [form, setForm] = useState({
    platform: account?.platform ?? firstOpenPlatform,
    username: account?.username ?? "",
    // "" is the Unassigned sentinel in the <select>; the API maps it to null.
    project_id: account ? (account.project_id == null ? "" : String(account.project_id)) : (defaultProjectId != null ? String(defaultProjectId) : ""),
    password: account?.password ?? "",
    email: account?.email ?? "",
    twofa: account?.twofa ?? "",
    notes: account?.notes ?? "",
  })
  const [projects, setProjects] = useState<Project[]>([])
  const [creatingProject, setCreatingProject] = useState(false)
  const [newProjectName, setNewProjectName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  useEffect(() => {
    fetch("/api/projects", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { projects: [] }))
      .then((d) => setProjects(d.projects || []))
      .catch(() => setProjects([]))
  }, [])

  async function createProject() {
    const name = newProjectName.trim()
    if (!name) return
    setError(null)
    const r = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, color: PROJECT_COLORS[projects.length % PROJECT_COLORS.length] }),
    })
    if (!r.ok) { setError((await r.json()).error || "Couldn't create that project"); return }
    const { project } = await r.json()
    setProjects((ps) => [...ps, project].sort((a, b) => a.name.localeCompare(b.name)))
    set("project_id", String(project.id))
    setNewProjectName(""); setCreatingProject(false)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setSaving(true)
    const r = await fetch(editing ? `/api/accounts/${account!.id}` : `/api/profiles/${profile.id}/accounts`, {
      method: editing ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, project_id: form.project_id === "" ? null : Number(form.project_id) }),
    })
    setSaving(false)
    if (!r.ok) { setError((await r.json()).error || "Failed to save"); return }
    onSaved(); onClose()
  }

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <form onSubmit={submit}>
          <div className="modal-head">
            <h2>{editing ? "Edit account" : "New account"}</h2>
            <p>A login riding on <b>{profile.name}</b>&rsquo;s proxy + fingerprint.</p>
          </div>
          <div className="modal-body">
            {error && <div style={{ color: "var(--red)", fontSize: 13, marginBottom: 12 }}>{error}</div>}
            <div className="field row2">
              <div>
                <label>Platform</label>
                <select value={form.platform} onChange={(e) => set("platform", e.target.value)} disabled={editing}>
                  {PLATFORMS.map((p) => {
                    const full = !editing && countByPlatform(p.key) >= MAX_ACCOUNTS_PER_PLATFORM
                    return (
                      <option key={p.key} value={p.key} disabled={full}>
                        {p.label}{full ? ` (${MAX_ACCOUNTS_PER_PLATFORM}/${MAX_ACCOUNTS_PER_PLATFORM} max)` : ""}
                      </option>
                    )
                  })}
                </select>
              </div>
              <div><label>Username / handle</label><input autoFocus value={form.username} onChange={(e) => set("username", e.target.value)} placeholder="caliente_clips_01" required /></div>
            </div>
            <div className="field">
              <label>Project / client</label>
              {creatingProject ? (
                <div className="inline-create">
                  <input
                    autoFocus value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="Adobe Ep 4"
                    // Enter would otherwise submit the whole account form.
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); createProject() } }}
                  />
                  <button type="button" className="btn sm" onClick={createProject} disabled={!newProjectName.trim()}>Create</button>
                  <button type="button" className="btn icon sm" title="Cancel" onClick={() => { setCreatingProject(false); setNewProjectName("") }}><X size={13} /></button>
                </div>
              ) : (
                <div className="inline-create">
                  <select value={form.project_id} onChange={(e) => set("project_id", e.target.value)}>
                    <option value="">Unassigned</option>
                    {projects.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
                  </select>
                  <button type="button" className="btn sm" onClick={() => setCreatingProject(true)}><Plus size={13} /> New</button>
                </div>
              )}
              <div className="field-hint">Which client or campaign this account works for. Keep accounts for different clients on separate IPs where you can — sharing one IP links their footprints.</div>
            </div>
            <div className="field row2">
              <div><label>Password</label><input type="password" value={form.password} onChange={(e) => set("password", e.target.value)} /></div>
              <div><label>Recovery email</label><input value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
            </div>
            <div className="field row2">
              <div><label>2FA</label><input value={form.twofa} onChange={(e) => set("twofa", e.target.value)} placeholder="Secret key or backup codes" /></div>
              <div><label>Notes</label><input value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Ban history, etc." /></div>
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={saving || !form.username.trim() || creatingProject}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
