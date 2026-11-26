"use client"

import { useState } from "react"

export type EditProject = { id: number; name: string; color: string; notes?: string | null }

export default function ProjectModal({
  project, onClose, onSaved,
}: {
  project?: EditProject | null
  onClose: () => void
  onSaved: (id: number) => void
}) {
  const editing = !!project
  const [name, setName] = useState(project?.name ?? "")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setSaving(true)
    const r = await fetch(editing ? `/api/projects/${project!.id}` : "/api/projects", {
      method: editing ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    })
    setSaving(false)
    if (!r.ok) { setError((await r.json()).error || "Failed to save"); return }
    const { project: saved } = await r.json()
    onSaved(saved.id); onClose()
  }

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" style={{ maxWidth: 420 }} onMouseDown={(e) => e.stopPropagation()}>
        <form onSubmit={submit}>
          <div className="modal-head">
            <h2>{editing ? "Edit project" : "New project"}</h2>
            <p>The client or campaign an account works for.</p>
          </div>
          <div className="modal-body">
            {error && <div style={{ color: "var(--red)", fontSize: 13, marginBottom: 12 }}>{error}</div>}
            <div className="field">
              <label>Name</label>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Adobe Ep 4" required />
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={saving || !name.trim()}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
