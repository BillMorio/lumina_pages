"use client"

import { useEffect, useState } from "react"
import { Check, Trash2 } from "lucide-react"

const PLACEHOLDER = `Paste this account's cookies, e.g.

{
  "reddit_session": "...",
  "token_v2": "...",
  "loid": "..."
}

— a { name: value } map, or a full cookie array export.`

export default function CookiesModal({
  profile, onClose, onSaved,
}: {
  profile: { id: number; name: string; username: string | null }
  onClose: () => void
  onSaved: () => void
}) {
  const [have, setHave] = useState(false)
  const [text, setText] = useState("")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const r = await fetch(`/api/profiles/${profile.id}/cookies`, { cache: "no-store" })
    const d = await r.json().catch(() => ({}))
    setHave(!!d.hasCookies)
  }
  useEffect(() => { load() }, []) // eslint-disable-line

  async function save() {
    setSaving(true); setMsg(null)
    const r = await fetch(`/api/profiles/${profile.id}/cookies`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ cookies: text }),
    })
    const d = await r.json().catch(() => ({}))
    setSaving(false)
    if (!r.ok) { setMsg({ ok: false, text: d.error || "Failed" }); return }
    setMsg({ ok: true, text: `Saved ${d.count} cookies — it'll launch logged in.` })
    setText(""); load(); onSaved()
  }
  async function clear() {
    await fetch(`/api/profiles/${profile.id}/cookies`, { method: "DELETE" })
    load(); onSaved()
  }

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 600 }}>
        <div className="modal-head">
          <h2>Session · {profile.username ? `u/${profile.username}` : profile.name}</h2>
          <p>Import a Reddit session (from reddit.com in DevTools → Application → Cookies) so this profile launches already logged in.</p>
        </div>
        <div className="modal-body">
          {have && (
            <div className="field">
              <label>Imported session</label>
              <span className="pchip" style={{ background: "#FF450022", color: "#FF4500", border: "1px solid #FF450055" }}>
                <Check size={12} /> logged in
                <Trash2 size={12} style={{ cursor: "pointer", marginLeft: 2 }} onClick={clear} />
              </span>
            </div>
          )}
          <div className="field">
            <label>Cookies JSON</label>
            <textarea
              value={text} onChange={(e) => setText(e.target.value)} placeholder={PLACEHOLDER}
              style={{ width: "100%", minHeight: 170, background: "var(--bg)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 9, padding: "10px 12px", fontFamily: "ui-monospace, monospace", fontSize: 12.5, resize: "vertical" }}
            />
          </div>
          {msg && <div style={{ color: msg.ok ? "var(--green)" : "var(--red)", fontSize: 13 }}>{msg.text}</div>}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn ghost" onClick={onClose}>Done</button>
          <button type="button" className="btn primary" disabled={saving || !text.trim()} onClick={save}>
            {saving ? "Saving…" : "Save session"}
          </button>
        </div>
      </div>
    </div>
  )
}
