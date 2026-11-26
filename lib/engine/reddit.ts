// Reddit account health check. Fetches the account's PUBLIC profile JSON
// (https://www.reddit.com/user/<name>/about.json) — no login, no cookies —
// THROUGH THE ACCOUNT'S OWN PROXY, so the lookup comes from the same IP the
// account always uses and never from the operator's home IP.
//
// How Reddit answers a logged-out about.json:
//   200 + data.is_suspended  → suspended
//   200 + normal data        → active (karma, created date, verified email)
//   404                      → shadowbanned, or the account doesn't exist /
//                              was deleted (logged out, Reddit can't tell us
//                              which — the UI says so)
//   403 / 429 / other        → "blocked": Reddit refused or rate-limited the
//                              lookup from this IP. Says nothing about the
//                              account itself.
import http from "node:http"
import tls from "node:tls"
import type { RedditCheck } from "./store"

type Proxy = { server: string; username?: string | null; password?: string | null } | null

const REDDIT = "www.reddit.com"

// Minimal HTTPS-over-HTTP-CONNECT client (no extra dependency): open a tunnel
// through the proxy, then speak TLS to reddit.com inside it.
function getViaProxy(HOST: string, path: string, proxy: Proxy, userAgent: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed out after 25s")), 25000)
    const done = (fn: () => void) => { clearTimeout(timer); fn() }

    const speakTls = (socket?: import("node:net").Socket) => {
      const tlsSock = tls.connect({ host: HOST, servername: HOST, port: 443, ...(socket ? { socket } : {}) }, () => {
        tlsSock.write(
          `GET ${path} HTTP/1.1\r\nHost: ${HOST}\r\nUser-Agent: ${userAgent}\r\n` +
          `Accept: application/json\r\nAccept-Language: en-US,en;q=0.9\r\nConnection: close\r\n\r\n`,
        )
      })
      const chunks: Buffer[] = []
      tlsSock.on("data", (c) => chunks.push(c))
      tlsSock.on("error", (e) => done(() => reject(e)))
      tlsSock.on("end", () => done(() => {
        const raw = Buffer.concat(chunks).toString("utf8")
        const [head, ...rest] = raw.split("\r\n\r\n")
        const status = Number(head.match(/^HTTP\/1\.[01] (\d{3})/)?.[1] ?? 0)
        let body = rest.join("\r\n\r\n")
        if (/transfer-encoding:\s*chunked/i.test(head)) body = dechunk(body)
        resolve({ status, body })
      }))
    }

    if (!proxy?.server) {
      // Never look an account up from the home IP.
      done(() => reject(new Error("no IP/proxy — refusing to connect from your home IP")))
      return
    }
    const u = new URL(proxy.server.includes("://") ? proxy.server : `http://${proxy.server}`)
    const headers: Record<string, string> = { Host: `${HOST}:443` }
    if (proxy.username) {
      headers["Proxy-Authorization"] = "Basic " + Buffer.from(`${proxy.username}:${proxy.password ?? ""}`).toString("base64")
    }
    const req = http.request({ host: u.hostname, port: Number(u.port || 80), method: "CONNECT", path: `${HOST}:443`, headers })
    req.on("connect", (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy()
        done(() => reject(new Error(`proxy refused the tunnel (HTTP ${res.statusCode})`)))
        return
      }
      speakTls(socket)
    })
    req.on("error", (e) => done(() => reject(e)))
    req.end()
  })
}

function dechunk(s: string): string {
  let out = ""
  let i = 0
  while (i < s.length) {
    const nl = s.indexOf("\r\n", i)
    if (nl < 0) break
    const size = parseInt(s.slice(i, nl), 16)
    if (!size) break
    out += s.slice(nl + 2, nl + 2 + size)
    i = nl + 2 + size + 2
  }
  return out
}

export async function checkRedditAccount(username: string, proxy: Proxy, userAgent: string): Promise<RedditCheck & { detail: string }> {
  const name = username.replace(/^\/?u\//i, "").trim()
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(name)) {
    return { reddit_status: "not_found", detail: `"${username}" isn't a valid Reddit username` }
  }
  const { status, body } = await getViaProxy(REDDIT, `/user/${encodeURIComponent(name)}/about.json?raw_json=1`, proxy, userAgent)

  if (status === 404) {
    return { reddit_status: "shadowbanned", detail: "Reddit returns 404 for this profile: shadowbanned, or the account doesn't exist / was deleted" }
  }
  if (status !== 200) {
    return { reddit_status: "blocked", detail: `Reddit refused the lookup from this IP (HTTP ${status}) — this says nothing about the account; try again later` }
  }
  let data: Record<string, unknown> = {}
  try {
    data = (JSON.parse(body)?.data ?? {}) as Record<string, unknown>
  } catch {
    return { reddit_status: "blocked", detail: "Reddit answered with a non-JSON page (likely a block/captcha page for this IP)" }
  }
  if (data.is_suspended) {
    return { reddit_status: "suspended", detail: "Reddit reports this account as suspended" }
  }
  const created = typeof data.created_utc === "number" ? new Date(data.created_utc * 1000).toISOString() : null
  return {
    reddit_status: "active",
    link_karma: typeof data.link_karma === "number" ? data.link_karma : null,
    comment_karma: typeof data.comment_karma === "number" ? data.comment_karma : null,
    reddit_created_at: created,
    email_verified: typeof data.has_verified_email === "boolean" ? data.has_verified_email : null,
    detail: "Profile is publicly visible — not shadowbanned",
  }
}

// Connectivity test for an IP: asks api.ipify.org through the proxy which
// address the internet sees, and how long the round trip took.
export async function testProxy(proxy: Proxy): Promise<{ ok: boolean; egress: string | null; ms: number; detail: string }> {
  const t0 = Date.now()
  try {
    const { status, body } = await getViaProxy("api.ipify.org", "/?format=json", proxy, "Mozilla/5.0")
    const ms = Date.now() - t0
    const egress = status === 200 ? (JSON.parse(body)?.ip ?? null) : null
    if (!egress) return { ok: false, egress: null, ms, detail: `Proxy answered but the IP lookup failed (HTTP ${status})` }
    const expected = proxy?.server.match(/(\d+\.\d+\.\d+\.\d+)/)?.[1]
    if (expected && egress !== expected) {
      return { ok: false, egress, ms, detail: `Works, but exits on ${egress} instead of ${expected} — profiles on it will refuse to start` }
    }
    return { ok: true, egress, ms, detail: `Working — exits on ${egress} (${ms} ms)` }
  } catch (e) {
    return { ok: false, egress: null, ms: Date.now() - t0, detail: `Not working: ${(e as Error).message}` }
  }
}
