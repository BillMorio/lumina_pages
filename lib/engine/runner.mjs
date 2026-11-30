// Standalone profile-browser runner. Spawned as a child process by the engine
// manager with a single arg: the path to a JSON config for ONE profile. Opens
// a stealthed, proxied, fingerprinted, PERSISTENT Chromium so the operator can
// sign up / log in / warm the account. Owns the browser for its whole
// lifetime — closing the window ends this process (which the manager watches
// to flip status back to idle).
//
// Identity per profile:
//   - its own userDataDir → own cookies, localStorage, IndexedDB, cache (where
//     sites keep their device IDs — Reddit's `loid` etc.)
//   - its own generated device (cores, memory, GPU, canvas + audio noise seed),
//     stable across launches, different from every other profile
//   - its IP's proxy, with WebRTC forced through the proxy so the real IP
//     can't leak via STUN
//
// Hard safety: no proxy → refuse to start. With a proxy, the egress IP must
// equal the proxy's IP BEFORE touching Reddit, or the window is closed.

import { chromium } from "playwright-extra"
import StealthPlugin from "puppeteer-extra-plugin-stealth"
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs"
import path from "node:path"
import { deviceInit } from "./device-init.mjs"
import { startProxyRelay } from "./proxy-relay.mjs"

// Stealth's own versions of these would overwrite the profile's device with
// the SAME fixed values for every profile (4 cores, "Intel Iris OpenGL") —
// the per-profile device below sets them instead.
const stealth = StealthPlugin()
for (const e of ["navigator.hardwareConcurrency", "webgl.vendor", "navigator.languages"]) stealth.enabledEvasions.delete(e)
chromium.use(stealth)

const configPath = process.argv[2]
if (!configPath) {
  console.error("runner: missing config path arg")
  process.exit(1)
}
const cfg = JSON.parse(readFileSync(configPath, "utf8"))
const { id, name, fingerprint: fp, device, proxy, userDataDir, cookies, startUrl } = cfg

if (!proxy?.server) {
  console.error(`[profile ${id}] ABORT: no IP/proxy — a profile is never started on the home IP.`)
  process.exit(2)
}

mkdirSync(userDataDir, { recursive: true })

// Mark the last session as a clean exit, so Chromium doesn't greet the
// operator with "Chromium didn't shut down correctly — Restore pages?" when a
// previous run was stopped from the app or the computer shut down.
try {
  const prefsFile = path.join(userDataDir, "Default", "Preferences")
  if (existsSync(prefsFile)) {
    const prefs = JSON.parse(readFileSync(prefsFile, "utf8"))
    prefs.profile = { ...(prefs.profile || {}), exit_type: "Normal", exited_cleanly: true }
    writeFileSync(prefsFile, JSON.stringify(prefs))
  }
} catch {}

// Every tab goes through a private relay that logs in to the profile's proxy
// itself (see proxy-relay.mjs) — so hand-opened tabs never hang on a proxy
// login prompt. Chromium only ever sees 127.0.0.1, with no credentials.
const relay = await startProxyRelay({ server: proxy.server, username: proxy.username, password: proxy.password })

console.log(`[profile ${id}] "${name}" launching — ${device?.gpuLabel ?? "?"}, ${device?.hardwareConcurrency ?? "?"} cores, tz=${fp.timezoneId}, proxy=${proxy.server} (via local relay ${relay.url})`)

const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  proxy: { server: relay.url },
  userAgent: fp.userAgent,
  // viewport: null lets the page size follow the real OS window instead of a
  // fixed emulated viewport.
  viewport: null,
  locale: fp.locale,
  timezoneId: fp.timezoneId,
  args: [
    "--disable-blink-features=AutomationControlled",
    "--start-maximized",
    // WebRTC may only use the proxied route — stops STUN from revealing the
    // machine's real public/local IP behind the proxy.
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--webrtc-ip-handling-policy=disable_non_proxied_udp",
    // Belt and braces with the Preferences fix above.
    "--hide-crash-restore-bubble",
  ],
})

// Clean shutdown: when the app stops this profile (IPC "close" message, or a
// normal kill signal), close the browser properly instead of dying mid-write.
let closing = false
async function shutdown(code = 0) {
  if (closing) return
  closing = true
  console.log(`[profile ${id}] closing the browser cleanly…`)
  const force = setTimeout(() => process.exit(code), 8000)
  await context.close().catch(() => {})
  await relay.close().catch(() => {})
  clearTimeout(force)
  process.exit(code)
}
process.on("message", (m) => { if (m?.type === "close") shutdown(0) })
process.on("SIGTERM", () => shutdown(0))
process.on("SIGINT", () => shutdown(0))

await context.addInitScript(deviceInit, { platform: fp.platform || "Win32", locale: fp.locale || "en-US", dev: device || null })

if (Array.isArray(cookies) && cookies.length) {
  try {
    await context.addCookies(cookies)
    console.log(`[profile ${id}] injected ${cookies.length} Reddit session cookies`)
  } catch (e) {
    console.log(`[profile ${id}] cookie injection failed: ${e.message}`)
  }
}

const page = context.pages()[0] || (await context.newPage())

// ── IP CHECK (every launch, before any Reddit activity) ──────────────────────
// 1. Ask an IP-lookup service which address this browser exits on.
// 2. Compare it to the profile's IP. Mismatch or no answer → show why, close.
// 3. Show the result in the window (IP, location, timezone) for a few
//    seconds so the operator sees it, then go to Reddit.
const expectedIp = (proxy.server.match(/(\d+\.\d+\.\d+\.\d+)/) || [])[1] ?? null
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])

async function showCheck({ ok, title, rows, footer }) {
  const color = ok ? "#2ECC71" : "#FF6B6B"
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>IP check · ${esc(name)}</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0B0D0E;color:#E3E8EA;font:15px/1.5 system-ui,sans-serif}
  .card{width:min(560px,92vw);background:#1A1F21;border:1px solid ${color}55;border-radius:16px;padding:28px 30px}
  .badge{display:inline-block;padding:4px 12px;border-radius:999px;background:${color}22;color:${color};font-weight:700;font-size:13px}
  h1{margin:14px 0 4px;font-size:22px;color:#F2F4F5}
  .sub{color:#8BA2AD;font-size:13px;margin-bottom:18px}
  table{width:100%;border-collapse:collapse}
  td{padding:9px 0;border-top:1px solid rgba(255,255,255,.07);vertical-align:top}
  td:first-child{color:#8BA2AD;width:42%}
  td:last-child{font-family:ui-monospace,monospace;font-size:13.5px}
  .good{color:#2ECC71}.bad{color:#FF6B6B}.warn{color:#F5B94A}
  .foot{margin-top:18px;color:#8BA2AD;font-size:13px}
</style></head><body><div class="card">
  <span class="badge">${ok ? "✓ IP check passed" : "✕ IP check failed"}</span>
  <h1>${esc(title)}</h1>
  <div class="sub">${esc(name)}</div>
  <table>${rows.map(([k, v, cls]) => `<tr><td>${esc(k)}</td><td class="${cls || ""}">${esc(v)}</td></tr>`).join("")}</table>
  <div class="foot">${esc(footer)}</div>
</div></body></html>`
  await page.setContent(html).catch(() => {})
}

// Tell the app how the IP check went (recorded as the IP's latest test).
const report = (ok, ip, detail) => { try { process.send?.({ type: "ipcheck", ok, ip, detail }) } catch {} }

async function abort(reason, rows, ip = null) {
  report(false, ip, reason)
  console.error(`[profile ${id}] ABORT: ${reason} — closing so the account is never exposed on the wrong IP.`)
  await showCheck({ ok: false, title: "Not opening Reddit", rows, footer: `${reason}. This window closes in 10 seconds.` })
  await new Promise((r) => setTimeout(r, 10000))
  await context.close().catch(() => {})
  process.exit(2)
}

let egress = null
try {
  await page.goto("https://api.ipify.org?format=json", { timeout: 30000 })
  egress = JSON.parse(await page.evaluate(() => document.body?.innerText || "{}")).ip ?? null
} catch (e) {
  await abort(`Couldn't reach the internet through this IP (${e.message.split("\n")[0]})`, [
    ["Profile IP", `${cfg.ipName ?? ""} · ${expectedIp ?? proxy.server}`],
    ["Browser exits on", "no answer", "bad"],
  ])
}
console.log(`[profile ${id}] egress IP = ${egress} (expected ${expectedIp ?? "proxy host"})`)
if (!egress || (expectedIp && egress !== expectedIp)) {
  await abort(egress ? `Exited on ${egress}, not this profile's IP` : "The IP lookup gave no address", [
    ["Profile IP", `${cfg.ipName ?? ""} · ${expectedIp ?? proxy.server}`],
    ["Browser exits on", egress ?? "unknown", "bad"],
  ], egress)
}

// Location of the exit IP (best effort — a lookup failure doesn't block).
let geo = null
try {
  await page.goto("https://ipinfo.io/json", { timeout: 12000 })
  geo = JSON.parse(await page.evaluate(() => document.body?.innerText || "{}"))
} catch {}
const where = geo?.city ? [geo.city, geo.region, geo.country].filter(Boolean).join(", ") : "unknown"
const tzMatch = geo?.timezone ? geo.timezone === fp.timezoneId : null
const rows = [
  ["Profile IP", `${cfg.ipName ?? ""} · ${expectedIp ?? proxy.server}`],
  ["Browser exits on", `${egress}  ${expectedIp ? "✓ match" : "(proxy is a hostname — not compared)"}`, expectedIp ? "good" : "warn"],
  ["IP location", where],
  ["Provider", geo?.org ?? "unknown"],
  ["Browser timezone", `${fp.timezoneId}${tzMatch === true ? "  ✓ matches the IP" : tzMatch === false ? `  ≠ IP is ${geo.timezone}` : ""}`, tzMatch === false ? "warn" : tzMatch ? "good" : ""],
]
report(true, egress, `Exits on ${egress}${where !== "unknown" ? ` (${where})` : ""}`)
console.log(`[profile ${id}] IP check passed — ${egress}, ${where}, tz ${fp.timezoneId}${tzMatch === false ? ` (IP says ${geo.timezone})` : ""}`)
await showCheck({ ok: true, title: `Exiting on ${egress}`, rows, footer: "Opening Reddit in 4 seconds…" })
await new Promise((r) => setTimeout(r, 4000))

try {
  const resp = await page.goto(startUrl || "https://www.reddit.com/", { timeout: 60000, waitUntil: "domcontentloaded" })
  console.log(`[profile ${id}] reddit responded HTTP ${resp ? resp.status() : "?"} — browser is yours.`)
} catch (e) {
  console.log(`[profile ${id}] reddit nav error: ${e.message}`)
}

console.log(`[profile ${id}] ready. Close the window when done.`)

context.on("close", () => process.exit(0))
