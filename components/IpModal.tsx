"use client"

import { useState } from "react"
import { type IpView, type ProfileView, TIMEZONES } from "./types"

export default function IpModal({
  ip, profiles, onClose, onSaved,
}: {
  ip: IpView | null // null = create
  profiles: ProfileView[]
  onClose: () => void
  onSaved: () => void
}) {
  const editing = !!ip
  const [form, setForm] = useState({
    name: ip?.name ?? "",
    proxy_server: ip?.proxy_server ?? "",
    proxy_username: ip?.proxy_username ?? "",
    proxy_password: ip?.proxy_password ?? "",
    timezone: ip?.timezone ?? "",
    notes: ip?.notes ?? "",
  })
  const [hooked, setHooked] = useState<Set<number>>(new Set(ip?.profiles.map((p) => p.id) ?? []))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  // Accept a pasted "host:port:user:pass" line and split it into the fields.
  function onServerChange(v: string) {
    const parts = v.trim().split(":")
    if (parts.length === 4 && !v.includes("://")) {
      setForm((f) => ({ ...f, proxy_server: `${parts[0]}:${parts[1]}`, proxy_username: parts[2], proxy_password: parts[3] }))
    } else {
      set("proxy_server", v)
    }
  }

  function toggle(id: number) {
    setHooked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setSaving(true)
    const r = await fetch(editing ? `/api/ips/${ip!.id}` : "/api/ips", {
      method: editing ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, profile_ids: Array.from(hooked) }),
    })
    setSaving(false)
    if (!r.ok) { setError((await r.json().catch(() => ({}))).error || "Failed to save"); return }
    onSaved(); onClose()
  }

  const sorted = [...profiles].sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()}>
        <form onSubmit={submit}>
          <div className="modal-head">
            <h2>{editing ? `Edit ${ip!.name}` : "New IP"}</h2>
            <p>An IP is a proxy your profiles browse through. Paste <span className="mono">host:port:user:pass</span> into the address box to fill everything at once.</p>
          </div>
          <div className="modal-body">
            {error && <div className="form-error">{error}</div>}
            <div className="field">
              <label>Proxy address</label>
              <input autoFocus value={form.proxy_server} onChange={(e) => onServerChange(e.target.value)} placeholder="203.0.113.10:443" required />
            </div>
            <div className="field row2">
              <div><label>Proxy username</label><input value={form.proxy_username} onChange={(e) => set("proxy_username", e.target.value)} /></div>
              <div><label>Proxy password</label><input value={form.proxy_password} onChange={(e) => set("proxy_password", e.target.value)} /></div>
            </div>
            <div className="field row2">
              <div><label>Name <span className="label-dim">· optional</span></label><input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Denver CO (NTT)" /></div>
              <div>
                <label>Timezone <span className="label-dim">· where it exits</span></label>
                <input list="ip-tz-list" value={form.timezone} onChange={(e) => set("timezone", e.target.value)} placeholder="America/Denver" />
                <datalist id="ip-tz-list">{TIMEZONES.map((t) => <option key={t} value={t} />)}</datalist>
              </div>
            </div>
            <div className="field">
              <label>Notes</label>
              <input value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Provider, renewal date, etc." />
            </div>

            <div className="form-section">Profiles using this IP</div>
            {sorted.length === 0 ? (
              <div className="field-hint">No profiles yet — create them on the Profiles page, then hook them here (or pick this IP in the profile).</div>
            ) : (
              <div className="hook-list">
                {sorted.map((p) => {
                  const elsewhere = p.ip && p.ip.id !== ip?.id ? p.ip.name : null
                  const checked = hooked.has(p.id)
                  return (
                    <label key={p.id} className={`hook-row ${p.running ? "disabled" : ""}`} title={p.running ? "Stop this profile before changing its IP" : ""}>
                      <input type="checkbox" checked={checked} disabled={p.running} onChange={() => toggle(p.id)} />
                      <span className="hook-name">{p.name}</span>
                      {p.username && <span className="hook-dim">u/{p.username}</span>}
                      <span className="spacer" />
                      {elsewhere && <span className={`hook-dim ${checked ? "warn" : ""}`}>{checked ? `moves here from ${elsewhere}` : `on ${elsewhere}`}</span>}
                      {p.running && <span className="hook-dim">running</span>}
                    </label>
                  )
                })}
              </div>
            )}
            {hooked.size > 1 && (
              <div className="field-hint warn" style={{ marginTop: 8 }}>
                {hooked.size} profiles on one IP. Reddit links accounts that share an IP — a ban on one can take the others with it.
              </div>
            )}
          </div>
          <div className="modal-foot">
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={saving || !form.proxy_server.trim()}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add IP"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
