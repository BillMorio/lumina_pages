"use client"

import { useEffect, useState } from "react"
import { Plus, X } from "lucide-react"
import { type ProfileView, type IpView, PRESETS, TIMEZONES, proxyHost } from "./types"

type Project = { id: number; name: string; color: string }

// Picked so adjacent projects in the filter stay visually distinct.
const PROJECT_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#a855f7", "#ec4899", "#14b8a6"]

export default function ProfileModal({
  profile, ips, defaultProjectId, onClose, onSaved,
}: {
  profile: ProfileView | null // null = create
  ips: IpView[]
  defaultProjectId?: number | null
  onClose: () => void
  onSaved: () => void
}) {
  const editing = !!profile
  const [form, setForm] = useState({
    name: profile?.name ?? "",
    ip_id: profile?.ip_id != null ? String(profile.ip_id) : "",
    project_id: profile ? (profile.project_id == null ? "" : String(profile.project_id)) : (defaultProjectId != null ? String(defaultProjectId) : ""),
    fingerprint_preset: profile?.fingerprint_preset ?? "us-win",
    timezone_override: profile?.timezone_override ?? "",
    username: profile?.username ?? "",
    password: profile?.password ?? "",
    email: profile?.email ?? "",
    twofa: profile?.twofa ?? "",
    subreddits: profile?.subreddits ?? "",
    notes: profile?.notes ?? "",
  })
  const [newDevice, setNewDevice] = useState(false)
  const [projects, setProjects] = useState<Project[]>([])
  const [creatingProject, setCreatingProject] = useState(false)
  const [newProjectName, setNewProjectName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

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
    const r = await fetch(editing ? `/api/profiles/${profile!.id}` : "/api/profiles", {
      method: editing ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...form,
        ip_id: form.ip_id === "" ? null : Number(form.ip_id),
        project_id: form.project_id === "" ? null : Number(form.project_id),
        regenerate_device: newDevice,
      }),
    })
    setSaving(false)
    if (!r.ok) { setError((await r.json().catch(() => ({}))).error || "Failed to save"); return }
    onSaved(); onClose()
  }

  const chosenIp = ips.find((i) => String(i.id) === form.ip_id)
  // Others already on the chosen IP (not counting this profile itself).
  const othersOnIp = chosenIp ? chosenIp.profiles.filter((x) => x.id !== profile?.id) : []

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()}>
        <form onSubmit={submit}>
          <div className="modal-head">
            <h2>{editing ? `Edit ${profile!.name}` : "New profile"}</h2>
            <p>A profile is one browser with its own device. Only the name is required — everything else can be filled in later.</p>
          </div>
          <div className="modal-body">
            {error && <div className="form-error">{error}</div>}

            <div className="field">
              <label>Profile name</label>
              <input autoFocus value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Gaming clips #1" required />
            </div>

            <div className="field">
              <label>IP</label>
              <select value={form.ip_id} onChange={(e) => set("ip_id", e.target.value)}>
                <option value="">No IP yet (can&rsquo;t start)</option>
                {ips.map((ip) => {
                  const n = ip.profiles.filter((x) => x.id !== profile?.id).length
                  return (
                    <option key={ip.id} value={String(ip.id)}>
                      {ip.name} · {proxyHost(ip.proxy_server)}{n ? ` · ${n} other profile${n === 1 ? "" : "s"}` : ""}
                    </option>
                  )
                })}
              </select>
              {othersOnIp.length > 0 ? (
                <div className="field-hint warn">
                  Already used by {othersOnIp.map((x) => x.name).join(", ")}. Reddit links accounts that share an IP — a ban on one can take the others with it.
                </div>
              ) : (
                <div className="field-hint">The proxy this profile always browses through. {ips.length === 0 && "Add IPs on the IPs page."}</div>
              )}
            </div>

            <div className="field">
              <label>Project / client</label>
              {creatingProject ? (
                <div className="inline-create">
                  <input
                    autoFocus value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="Adobe Ep 4"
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
            </div>

            <div className="form-section">Device</div>
            <div className="field row2">
              <div>
                <label>Language &amp; region</label>
                <select value={form.fingerprint_preset} onChange={(e) => set("fingerprint_preset", e.target.value)}>
                  {PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                  {!PRESETS.some((p) => p.key === form.fingerprint_preset) && <option value={form.fingerprint_preset}>US English</option>}
                </select>
              </div>
              <div>
                <label>Timezone</label>
                <input
                  list="tz-list" value={form.timezone_override} onChange={(e) => set("timezone_override", e.target.value)}
                  placeholder={chosenIp?.timezone ? `From IP: ${chosenIp.timezone}` : "From the IP"}
                />
                <datalist id="tz-list">{TIMEZONES.map((t) => <option key={t} value={t} />)}</datalist>
              </div>
            </div>
            {editing ? (
              <>
                <div className="field-hint" style={{ marginTop: -8, marginBottom: 10 }}>
                  This profile&rsquo;s device: <span className="mono">{profile!.device}</span>
                </div>
                <label className="field-check" style={{ marginBottom: 14 }}>
                  <input type="checkbox" checked={newDevice} onChange={(e) => setNewDevice(e.target.checked)} />
                  Give it a brand-new device (Reddit will see a different machine — avoid on a warmed account)
                </label>
              </>
            ) : (
              <div className="field-hint" style={{ marginTop: -8, marginBottom: 14 }}>
                A unique device (graphics card, CPU, canvas and audio fingerprints) is generated for this profile and kept for good, with a matching version for PCs and for Macs. The browser always shows the real Chrome version and operating system of the computer it opens on. Leave timezone blank to match the IP.
              </div>
            )}

            <div className="form-section">Reddit account <span>optional</span></div>
            <div className="field row2">
              <div><label>Username</label><input value={form.username} onChange={(e) => set("username", e.target.value)} placeholder="u/quiet_lantern_42" /></div>
              <div><label>Password</label><input type="password" value={form.password} onChange={(e) => set("password", e.target.value)} /></div>
            </div>
            <div className="field row2">
              <div><label>Email</label><input value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
              <div><label>2FA</label><input value={form.twofa} onChange={(e) => set("twofa", e.target.value)} placeholder="Secret key or backup codes" /></div>
            </div>
            <div className="field">
              <label>Subreddits it&rsquo;s warming up in</label>
              <input value={form.subreddits} onChange={(e) => set("subreddits", e.target.value)} placeholder="r/AskReddit, r/videos, r/editors" />
            </div>
            <div className="field">
              <label>Notes</label>
              <input value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Ban history, warm-up stage, etc." />
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={saving || !form.name.trim() || creatingProject}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create profile"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
