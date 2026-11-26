import { listActivity, listBrowserSessions } from "@/lib/engine/store"
import PlatformIcon from "@/components/PlatformIcon"

function timeAgo(iso: string | null) {
  if (!iso) return "—"
  const norm = iso.includes("T") ? iso : iso.replace(" ", "T") + "Z"
  const t = new Date(norm).getTime()
  if (Number.isNaN(t)) return "—"
  const d = (Date.now() - t) / 1000
  if (d < 45) return "just now"
  if (d < 3600) return `${Math.floor(d / 60)}m ago`
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`
  return `${Math.floor(d / 86400)}d ago`
}

function formatSeconds(s: number) {
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

function liveDuration(startIso: string) {
  const start = new Date(startIso.includes("T") ? startIso : startIso.replace(" ", "T") + "Z").getTime()
  return formatSeconds(Math.max(0, Math.round((Date.now() - start) / 1000)))
}

const ACTION_LABEL: Record<string, string> = {
  login: "logged in",
  logout: "logged out",
  "profile.create": "created profile",
  "profile.update": "edited profile",
  "profile.delete": "deleted profile",
  "profile.launch": "started profile",
  "profile.stop": "stopped profile",
  "profile.check": "checked",
  "profile.cookies_import": "imported session for",
  "profile.cookies_clear": "cleared session for",
  "ip.create": "added IP",
  "ip.update": "edited IP",
  "ip.delete": "deleted IP",
  "project.create": "created project",
  "project.update": "edited project",
  "project.delete": "deleted project",
}

function describe(action: string, meta: Record<string, unknown> | null): string {
  const label = ACTION_LABEL[action] || action
  if (!meta) return label
  const bits: string[] = []
  if (meta.name) bits.push(String(meta.name))
  if (meta.username) bits.push(`(u/${meta.username})`)
  if (meta.ipName && action === "profile.launch") bits.push(`on ${meta.ipName}`)
  if (action === "profile.check" && meta.status) bits.push(`→ ${meta.status}`)
  if (meta.newDevice) bits.push("· new device")
  if (typeof meta.count === "number" && action.startsWith("profile.cookies")) bits.push(`· ${meta.count} cookies`)
  if (action === "ip.delete" && typeof meta.unhooked === "number" && meta.unhooked > 0) {
    bits.push(`· ${meta.unhooked} profile${meta.unhooked === 1 ? "" : "s"} now without an IP`)
  }
  if (action === "project.delete" && typeof meta.detachedAccounts === "number" && meta.detachedAccounts > 0) {
    bits.push(`· ${meta.detachedAccounts} profile${meta.detachedAccounts === 1 ? "" : "s"} now unassigned`)
  }
  return bits.length ? `${label} ${bits.join(" ")}` : label
}

export default async function ActivityPage() {
  const [sessions, activity] = await Promise.all([listBrowserSessions(200), listActivity(200)])

  return (
    <div className="content">
      <header className="topbar">
        <div>
          <div className="eyebrow">Log</div>
          <h1>Activity <em>and sessions</em></h1>
          <p className="subtitle">Browser sessions per profile — who started what, on which IP, and for how long.</p>
        </div>
      </header>

      <div className="activity-cols">
          <div className="activity-panel">
            <div className="panel-head">Browser sessions</div>
            {sessions.length === 0 ? (
              <div className="acct-empty">No profiles have been started yet.</div>
            ) : (
              <div className="activity-list">
                {sessions.map((s, i) => (
                  <div key={i} className="session-row">
                    <PlatformIcon platform="reddit" size={16} />
                    <div className="session-id">
                      <div className="session-user">
                        {s.profileName || "Deleted profile"}
                        {s.username && <span className="session-platform"> · u/{s.username}</span>}
                      </div>
                      <div className="session-meta">
                        {s.ipName ? `on ${s.ipName}` : "IP unknown"} · started by {s.launchedByUsername || "unknown"}
                      </div>
                    </div>
                    <span className={`dot ${s.endedAt ? "" : "live"}`} />
                    <span className="session-duration">
                      {s.endedAt ? (s.durationSeconds != null ? formatSeconds(s.durationSeconds) : "—") : `${liveDuration(s.startedAt)} (running)`}
                    </span>
                    <span className="activity-time">{timeAgo(s.startedAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="activity-panel subtle">
            <div className="panel-head">Action log</div>
            {activity.length === 0 ? (
              <div className="acct-empty">Nothing logged yet.</div>
            ) : (
              <div className="activity-list">
                {activity.map((e) => {
                  const meta = e.meta ? JSON.parse(e.meta) : null
                  return (
                    <div key={e.id} className="activity-row">
                      <span className="activity-user">{e.username || "system"}</span>
                      <span className="activity-desc">{describe(e.action, meta)}</span>
                      <span className="activity-time">{timeAgo(e.created_at)}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
    </div>
  )
}
