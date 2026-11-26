"use client"

import { Play, Square, Trash2, Pencil, KeyRound, ArrowBigUp, ArrowBigDown, RefreshCw, MailCheck, Globe, Cpu, AlertTriangle, Lock, Clock } from "lucide-react"
import { type ProfileView, type ProjectRef, monogram, timeAgo, proxyHost } from "./types"

// Reddit-style account age: "3d", "5mo", "2y".
function accountAge(iso: string | null | undefined) {
  if (!iso) return null
  const days = (Date.now() - new Date(iso).getTime()) / 86400000
  if (days < 31) return `${Math.max(0, Math.floor(days))}d`
  if (days < 365) return `${Math.floor(days / 30.4)}mo`
  return `${Math.floor(days / 365)}y`
}
// Reddit-style compact numbers: 950, 1.2k, 34k.
function compact(n: number) {
  if (Math.abs(n) < 1000) return String(n)
  if (Math.abs(n) < 10000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`
  return `${Math.round(n / 1000)}k`
}

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  shadowbanned: "Shadowbanned?",
  suspended: "Suspended",
  not_found: "Not found",
  blocked: "Check blocked",
}
const STATUS_HINT: Record<string, string> = {
  active: "Public profile is visible — not shadowbanned or suspended.",
  shadowbanned: "Reddit returns 404 for this profile. Either it's shadowbanned, or the account doesn't exist yet / was deleted.",
  suspended: "Reddit reports this account as suspended.",
  not_found: "That isn't a valid Reddit username.",
  blocked: "Reddit refused the lookup from this IP (rate limit or block). This says nothing about the account — check again later.",
}

export default function ProfileCard({
  p, busy, project, sharedWith, onLaunch, onCheck, onStop, onDelete, onEdit, onCookies,
}: {
  p: ProfileView
  busy: boolean
  project?: ProjectRef
  // Names of the OTHER profiles hooked to the same IP.
  sharedWith: string[]
  onLaunch: () => void
  onCheck: () => void
  onStop: () => void
  onDelete: () => void
  onEdit: () => void
  onCookies: () => void
}) {
  const known = p.link_karma != null || p.comment_karma != null
  const karma = (p.link_karma ?? 0) + (p.comment_karma ?? 0)
  const age = accountAge(p.reddit_created_at)
  const subs = (p.subreddits || "").split(",").map((s) => s.trim()).filter(Boolean)
  const status = p.username ? p.reddit_status : null
  const noIp = !p.ip
  const noIpHint = "This profile has no IP. Edit it (or go to IPs) and hook it to one — a profile can't start without an IP."
  // Open on someone else's computer: locked here until they close it.
  const inUseElsewhere = p.running && !p.onThisComputer
  const who = p.last_used_by ? ` by ${p.last_used_by}` : ""
  const lockHint = `Open on ${p.host}${who} since ${timeAgo(p.last_used_at)}. A profile can only be open on one computer at a time — it unlocks when they close it.`

  return (
    <div className={`acct-card rd ${noIp ? "no-ip" : ""} ${inUseElsewhere ? "in-use" : ""}`}>
      <div className="vote-rail" title={known ? `${karma} total karma` : "Karma unknown — run a check"}>
        <ArrowBigUp size={20} className="up" />
        <span className={`karma ${known ? "" : "unknown"}`}>{known ? compact(karma) : "–"}</span>
        <ArrowBigDown size={20} className="down" />
      </div>
      <div className="acct-main">
        <div className="acct-card-top">
          <div className="acct-avatar rd">{monogram(p.name)}</div>
          <div className="acct-card-id">
            <div className="acct-card-user" title={p.name}>{p.name}</div>
            {p.username
              ? <div className="pcard-user" title={`u/${p.username}`}><span className="u-prefix">u/</span>{p.username}</div>
              : <div className="pcard-user muted">No Reddit account yet</div>}
          </div>
          {p.username && (
            <span
              className={`rstatus ${status ?? ""}`}
              title={status ? `${STATUS_HINT[status] ?? status} (checked ${timeAgo(p.status_checked_at)})` : "Never checked — press the refresh button"}
            >
              {status ? STATUS_LABEL[status] ?? status : "Unchecked"}
            </span>
          )}
        </div>

        {inUseElsewhere && (
          <div className="inuse-badge" title={lockHint}>
            <Lock size={13} />
            <span>In use on <b>{p.host}</b>{p.last_used_by && <> by <b>{p.last_used_by}</b></>}</span>
          </div>
        )}

        <div className="pcard-lines">
          {p.ip ? (
            <div className="pcard-line" title={`${p.ip.name} — ${proxyHost(p.ip.proxy_server)}`}>
              <Globe size={13} />
              <span className="pcard-ip-name">{p.ip.name}</span>
              <span className="mono pcard-dim">{proxyHost(p.ip.proxy_server).replace(/:\d+$/, "")}</span>
            </div>
          ) : (
            <div className="pcard-line warn" title={noIpHint}><AlertTriangle size={13} /> No IP — can&rsquo;t start</div>
          )}
          <div className="pcard-line" title="This profile's own device fingerprint — no other profile has it">
            <Cpu size={13} /><span className="mono pcard-dim">{p.device}</span>
          </div>
          {sharedWith.length > 0 && (
            <div
              className="pcard-line amber"
              title={`Also on this IP: ${sharedWith.join(", ")}. Reddit links accounts that share an IP — a ban on one can take the others with it.`}
            >
              <AlertTriangle size={13} /> Shares its IP with {sharedWith.length} other profile{sharedWith.length === 1 ? "" : "s"}
            </div>
          )}
        </div>

        {(known || age || p.email_verified) && (
          <div className="acct-facts">
            {age && <span><b>{age}</b> old</span>}
            {p.link_karma != null && <span><b>{compact(p.link_karma)}</b> post</span>}
            {p.comment_karma != null && <span><b>{compact(p.comment_karma)}</b> comment</span>}
            {p.email_verified && <span className="ok" title="Email verified"><MailCheck size={12} style={{ verticalAlign: -2 }} /> verified</span>}
          </div>
        )}

        {(subs.length > 0 || project) && (
          <div className="sub-chips">
            {project && <span className="project-chip" title={`Project: ${project.name}`}>{project.name}</span>}
            {subs.slice(0, 4).map((s) => <span key={s} className="sub-chip" title={`r/${s}`}>r/{s}</span>)}
            {subs.length > 4 && <span className="sub-chip" title={subs.slice(4).map((s) => `r/${s}`).join(", ")}>+{subs.length - 4}</span>}
          </div>
        )}

        <div className="pcard-usage" title={p.last_used_at ? new Date(p.last_used_at).toLocaleString() : undefined}>
          <Clock size={12} />
          {p.running && p.onThisComputer ? (
            <span><span className="dot live" /> Open on this computer · started {timeAgo(p.last_used_at)}</span>
          ) : p.running ? (
            <span>Opened {timeAgo(p.last_used_at)}{who}</span>
          ) : p.last_used_at ? (
            <span>Last used {timeAgo(p.last_used_at)}{who}{p.last_host ? ` on ${p.last_host}` : ""}</span>
          ) : (
            <span>Never used</span>
          )}
          {p.hasCookies && <span className="pcard-session" title="Session imported">● Session</span>}
        </div>

        <div className="acct-card-actions">
          {p.onThisComputer ? (
            <button className="btn danger sm block" disabled={busy} onClick={onStop}><Square size={12} /> Stop</button>
          ) : inUseElsewhere ? (
            <button className="btn sm block" disabled title={lockHint}><Lock size={12} /> In use on {p.host}</button>
          ) : (
            <button className="btn primary sm block" disabled={busy || noIp} title={noIp ? noIpHint : "Open this profile's browser on its IP"} onClick={onLaunch}>
              <Play size={12} /> Launch
            </button>
          )}
        </div>
        <div className="acct-card-icons">
          <button
            className="btn icon xs" disabled={busy || !p.username || noIp} onClick={onCheck}
            title={!p.username ? "Add a Reddit username to check it" : noIp ? "Needs an IP to check through" : "Check status & karma (through this IP)"}
          >
            <RefreshCw size={14} />
          </button>
          <button className="btn icon xs" title="Session / cookies" disabled={busy} onClick={onCookies}><KeyRound size={14} /></button>
          <button className="btn icon xs" title="Edit profile" disabled={busy || p.running} onClick={onEdit}><Pencil size={14} /></button>
          <button className="btn icon xs danger" title="Delete profile" disabled={busy || p.running} onClick={onDelete}><Trash2 size={14} /></button>
        </div>
      </div>
    </div>
  )
}
