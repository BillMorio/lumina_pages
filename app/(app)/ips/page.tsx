"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import Link from "next/link"
import { Plus, Search, X, Globe2, AlertTriangle, Activity, CheckCircle2, XCircle, CircleDashed } from "lucide-react"
import IpModal from "@/components/IpModal"
import ConfirmModal from "@/components/ConfirmModal"
import { type IpView, type ProfileView, monogram, proxyHost, timeAgo } from "@/components/types"

// A pass older than this is shown as "stale" — worth re-testing.
const STALE_MS = 24 * 3600 * 1000

function testState(ip: IpView): "ok" | "stale" | "bad" | "never" {
  if (!ip.last_tested_at) return "never"
  if (!ip.last_test_ok) return "bad"
  return Date.now() - new Date(ip.last_tested_at).getTime() > STALE_MS ? "stale" : "ok"
}

// "test · rhys" → "Test button (rhys)"; "launch · Gaming #1" → "launch of Gaming #1"
function sourceLabel(src: string | null) {
  if (!src) return ""
  const [kind, who] = src.split(" · ")
  return kind === "launch" ? `launch of ${who}` : `Test button${who ? ` (${who})` : ""}`
}

export default function IpsPage() {
  const [ips, setIps] = useState<IpView[]>([])
  const [profiles, setProfiles] = useState<ProfileView[]>([])
  const [editing, setEditing] = useState<IpView | null | undefined>(undefined) // undefined=closed, null=create
  const [confirming, setConfirming] = useState<{ title: string; body: string; run: () => void } | null>(null)
  const [testing, setTesting] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [connError, setConnError] = useState<string | null>(null)
  const [query, setQuery] = useState("")

  const load = useCallback(async () => {
    try {
      const [ir, pr] = await Promise.all([
        fetch("/api/ips", { cache: "no-store" }),
        fetch("/api/profiles", { cache: "no-store" }),
      ])
      if (!ir.ok) throw new Error(`Server responded ${ir.status}`)
      setIps((await ir.json()).ips || [])
      if (pr.ok) setProfiles((await pr.json()).profiles || [])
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

  async function test(ip: IpView) {
    setTesting((s) => new Set(s).add(ip.id))
    const r = await fetch(`/api/ips/${ip.id}/test`, { method: "POST" })
    if (!r.ok) flash((await r.json().catch(() => ({}))).error || "Test failed")
    await load() // the result is stored on the IP
    setTesting((s) => { const n = new Set(s); n.delete(ip.id); return n })
  }
  async function testAll() {
    await Promise.all(ips.map(test))
  }

  function confirmDelete(ip: IpView) {
    const n = ip.profiles.length
    setConfirming({
      title: `Delete ${ip.name}?`,
      body: n > 0
        ? `${n} profile${n === 1 ? " is" : "s are"} hooked to this IP (${ip.profiles.map((p) => p.name).join(", ")}). They won't be deleted, but they can't start until you give them another IP.`
        : "This removes the IP. This can't be undone.",
      run: async () => {
        const r = await fetch(`/api/ips/${ip.id}`, { method: "DELETE" })
        if (!r.ok) flash((await r.json().catch(() => ({}))).error || "Delete failed")
        load()
      },
    })
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return ips
    return ips.filter((ip) =>
      [ip.name, ip.proxy_server, ip.timezone, ip.notes, ...ip.profiles.map((p) => `${p.name} ${p.username ?? ""}`)]
        .some((v) => (v || "").toLowerCase().includes(q)))
  }, [ips, query])

  const shared = ips.filter((ip) => ip.profiles.length > 1).length
  const unused = ips.filter((ip) => ip.profiles.length === 0).length
  const failing = ips.filter((ip) => testState(ip) === "bad").length

  return (
    <div className="content">
      <header className="topbar">
        <div>
          <div className="eyebrow">Network</div>
          <h1>Your <em>IPs</em></h1>
          <p className="subtitle">The proxies your profiles browse through. Hook profiles to an IP here or from the profile itself — a profile never starts without one.</p>
        </div>
        <button className="btn primary cta" onClick={() => setEditing(null)}>
          <Plus size={16} /> New IP
        </button>
      </header>

      {connError && <div className="conn-banner">{connError}</div>}

      {loaded && ips.length > 0 && (
        <div className="stat-row">
          <div className="stat"><b>{ips.length}</b><span>{ips.length === 1 ? "IP" : "IPs"}</span></div>
          <div className="stat"><b>{unused}</b><span>Unused</span></div>
          {shared > 0 && <div className="stat flagged" title="IPs carrying more than one profile"><b>{shared}</b><span>Shared</span></div>}
          {failing > 0 && <div className="stat flagged" title="IPs whose last test or launch failed"><b>{failing}</b><span>Failing</span></div>}
          <button className="btn sm" onClick={testAll} disabled={testing.size > 0}><Activity size={13} /> Test all</button>
          <div className="search-box">
            <Search size={14} className="ic" />
            <input placeholder="Find an IP, address or profile" value={query} onChange={(e) => setQuery(e.target.value)} />
            {query && <X size={14} className="clear" onClick={() => setQuery("")} />}
          </div>
        </div>
      )}

      {connError ? null : loaded && ips.length === 0 ? (
        <div className="empty" style={{ marginTop: 28 }}>
          <Globe2 className="ic" size={30} />
          <h3>No IPs yet</h3>
          <p>Add a proxy (host:port plus its username and password). Then hook profiles to it.</p>
          <button className="btn primary cta" onClick={() => setEditing(null)}><Plus size={16} /> Add your first IP</button>
        </div>
      ) : loaded && visible.length === 0 ? (
        <div className="empty" style={{ marginTop: 28 }}>
          <Search className="ic" size={30} />
          <h3>Nothing matches</h3>
          <button className="btn ghost" onClick={() => setQuery("")}>Clear search</button>
        </div>
      ) : (
        <div className="ip-list">
          {visible.map((ip) => {
            const isTesting = testing.has(ip.id)
            const state = testState(ip)
            const anyRunning = ip.profiles.some((p) => p.running)
            return (
              <section key={ip.id} className="ip-card">
                <div className="avatar cluster-avatar">{monogram(ip.name)}</div>
                <div className="ip-main">
                  <div className="cluster-name-row">
                    <h2 className="cluster-name">{ip.name}</h2>
                    <span
                      className={`test-badge ${isTesting ? "testing" : state}`}
                      title={ip.last_tested_at
                        ? `${ip.last_test_detail ?? ""}
Checked ${new Date(ip.last_tested_at).toLocaleString()} by ${sourceLabel(ip.last_test_source)}`
                        : "Never tested. Press Test, or launch a profile on this IP."}
                    >
                      {isTesting ? <><Activity size={12} /> Testing…</>
                        : state === "ok" ? <><CheckCircle2 size={12} /> Working · {timeAgo(ip.last_tested_at)}</>
                        : state === "stale" ? <><CheckCircle2 size={12} /> Worked {timeAgo(ip.last_tested_at)}</>
                        : state === "bad" ? <><XCircle size={12} /> Failed · {timeAgo(ip.last_tested_at)}</>
                        : <><CircleDashed size={12} /> Never tested</>}
                    </span>
                    {ip.profiles.length > 1 && (
                      <span className="cluster-warn" title="Reddit links accounts that share an IP — a ban on one can take the others with it.">
                        <AlertTriangle size={12} /> {ip.profiles.length} profiles share this IP
                      </span>
                    )}
                  </div>
                  <div className="cluster-meta">
                    {proxyHost(ip.proxy_server)}
                    {ip.proxy_username ? " · with login" : " · no login"}
                    {ip.timezone ? ` · ${ip.timezone}` : " · no timezone set"}
                  </div>
                  {ip.notes && <div className="ip-notes">{ip.notes}</div>}
                  <div className="ip-profiles">
                    {ip.profiles.length === 0 ? (
                      <span className="hook-dim">No profiles on this IP</span>
                    ) : ip.profiles.map((p) => (
                      <Link key={p.id} href={`/?ip=${ip.id}`} className="ip-profile-chip" title={p.username ? `u/${p.username}` : "No Reddit account yet"}>
                        <span className={`dot ${p.running ? "live" : ""}`} />{p.name}
                      </Link>
                    ))}
                  </div>
                  {ip.last_tested_at && (
                    <div className={`ip-test ${state === "bad" ? "bad" : ""}`}>
                      {state === "bad" ? ip.last_test_detail : <>Exits on <span className="mono">{ip.last_test_ip}</span></>}
                      {" · "}checked {timeAgo(ip.last_tested_at)} by {sourceLabel(ip.last_test_source)}
                    </div>
                  )}
                </div>
                <div className="cluster-actions">
                  <button className="btn sm" disabled={isTesting} onClick={() => test(ip)}><Activity size={13} /> Test</button>
                  <button className="btn sm" onClick={() => setEditing(ip)}>Edit</button>
                  <button className="btn sm danger" disabled={anyRunning} title={anyRunning ? "Stop its running profiles first" : ""} onClick={() => confirmDelete(ip)}>Delete</button>
                </div>
              </section>
            )
          })}
        </div>
      )}

      {editing !== undefined && (
        <IpModal ip={editing} profiles={profiles} onClose={() => setEditing(undefined)} onSaved={load} />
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
