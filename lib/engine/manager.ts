// Engine manager: spawns/tracks/stops the per-profile browser runners.
//
// One profile, one computer at a time. `browser_profiles.host` is the lock:
// launching atomically claims it (claimProfile only succeeds while no computer
// holds it), and it's released when the browser closes. Anyone else sees the
// profile as "in use on <computer> by <operator>" and can't open it.
//
// Liveness:
//   - On the computer holding the lock, the runner's OS pid is checked
//     directly; a dead pid (window closed, crash) frees the lock.
//   - For other computers we can't probe their pids, so the holder refreshes
//     `heartbeat_at` every 30s while the browser is open. A heartbeat older
//     than STALE_AFTER means that computer went away (shut down, lost
//     network, app killed) and the lock is freed, so a profile can never get
//     stuck "in use" forever.
//
// A profile ALWAYS launches through its IP's proxy. No IP = no launch — there
// is no "home IP" fallback anywhere.

import { spawn, execFile } from "node:child_process"
import { hostname } from "node:os"
import path from "node:path"
import fs from "node:fs"
import {
  getProfile, updateProfile, getIp, profileDir, listProfiles,
  claimProfile, heartbeat, releaseProfile, setIpTest, type Profile,
} from "./store"
import { resolveFingerprint, parseDevice, generateDevice } from "./fingerprints"
import { cookiesForLaunch } from "./cookies"

const RUNNER = path.join(process.cwd(), "lib", "engine", "runner.mjs")
export const HOST = hostname()
const BEAT_EVERY_MS = 30_000
const STALE_AFTER_MS = 120_000 // 4 missed beats
const STARTING_GRACE_MS = 60_000
const GRACEFUL_STOP_MS = 8_000

// Live runner processes started by THIS server, by pid — kept on globalThis so
// a dev hot-reload doesn't lose them. Lets Stop ask the browser to close
// cleanly over IPC instead of killing it.
type Runner = import("node:child_process").ChildProcess
declare global {
  // eslint-disable-next-line no-var
  var __luminaRunners: Map<number, Runner> | undefined
}
const runners = (global.__luminaRunners ??= new Map<number, Runner>())

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const age = (iso: string | null) => (iso ? Date.now() - new Date(iso).getTime() : Infinity)

// Is this profile open somewhere right now? Frees locks that are provably dead.
async function liveCheck(p: Profile): Promise<boolean> {
  if (!p.host) return false
  if (p.host !== HOST) {
    if (age(p.heartbeat_at) < STALE_AFTER_MS) return true
    await releaseProfile(p.id, p.host) // that computer stopped beating — free it
    return false
  }
  if (p.pid && alive(p.pid)) return true
  if (!p.pid && p.status === "starting" && age(p.heartbeat_at) < STARTING_GRACE_MS) return true
  await releaseProfile(p.id, HOST)
  return false
}

export async function isRunning(profileId: number): Promise<boolean> {
  const p = await getProfile(profileId)
  return p ? liveCheck(p) : false
}

export async function runningIds(): Promise<number[]> {
  const profiles = await listProfiles()
  const flags = await Promise.all(profiles.map(liveCheck))
  return profiles.filter((_, i) => flags[i]).map((p) => p.id)
}

function inUseMessage(p: Profile): string {
  if (p.host === HOST) return `"${p.name}" is already open on this computer`
  return `"${p.name}" is in use on ${p.host}${p.last_used_by ? ` by ${p.last_used_by}` : ""} — a profile can only be open in one place at a time`
}

export async function launchProfile(
  profileId: number, opts: { startUrl?: string; by: string },
): Promise<{ ok: boolean; error?: string }> {
  const profile = await getProfile(profileId)
  if (!profile) return { ok: false, error: "Profile not found" }
  if (await liveCheck(profile)) return { ok: false, error: inUseMessage(profile) }
  // The one hard rule: never start a profile without an IP.
  if (!profile.ip_id) return { ok: false, error: `"${profile.name}" has no IP — hook it to an IP before starting it` }
  const ip = await getIp(profile.ip_id)
  if (!ip || !ip.proxy_server) return { ok: false, error: `"${profile.name}"'s IP is missing — pick another IP before starting it` }

  // Take the lock. Loses the race if another computer claimed it a moment ago.
  if (!(await claimProfile(profileId, HOST, opts.by))) {
    const now = await getProfile(profileId)
    return { ok: false, error: now ? inUseMessage(now) : "Profile not found" }
  }

  try {
    const fp = { ...resolveFingerprint(profile.fingerprint_preset) }
    fp.timezoneId = profile.timezone_override || ip.timezone || fp.timezoneId

    // Profiles without a device get one now; older single-OS devices are
    // upgraded to PC + Mac (keeping what they had). Either way, kept forever.
    let device = parseDevice(profile.fingerprint_json)
    if (!device) device = generateDevice()
    if (!profile.fingerprint_json?.includes('"v":2')) {
      await updateProfile(profileId, { fingerprint_json: JSON.stringify(device) })
    }

    const dir = profileDir(profileId)
    const cfg = {
      id: profile.id,
      name: profile.username ? `${profile.name} · u/${profile.username}` : profile.name,
      ipName: ip.name,
      startUrl: opts.startUrl ?? null,
      cookies: await cookiesForLaunch(profileId),
      fingerprint: fp,
      device,
      proxy: { server: ip.proxy_server, username: ip.proxy_username, password: ip.proxy_password },
      userDataDir: path.join(dir, "chromium"),
    }
    fs.writeFileSync(path.join(dir, "launch-config.json"), JSON.stringify(cfg, null, 2))

    // "ipc" lets the runner report its IP check back to us.
    const child = spawn(process.execPath, [RUNNER, path.join(dir, "launch-config.json")], {
      cwd: process.cwd(),
      stdio: ["inherit", "inherit", "inherit", "ipc"],
      detached: false,
    })
    await updateProfile(profileId, { status: "running", pid: child.pid ?? null })
    if (child.pid) runners.set(child.pid, child)

    const beat = setInterval(() => { heartbeat(profileId, HOST).catch(() => {}) }, BEAT_EVERY_MS)

    // A launch's IP check is a real-world test of the IP — record it on the IP.
    child.on("message", (m: unknown) => {
      const msg = m as { type?: string; ok?: boolean; ip?: string | null; detail?: string }
      if (msg?.type !== "ipcheck") return
      setIpTest(ip.id, {
        ok: !!msg.ok, ip: msg.ip ?? null, detail: msg.detail ?? "", source: `launch · ${profile.name}`,
      }).catch(() => {})
    })

    let settled = false
    const settle = () => {
      if (settled) return
      settled = true
      clearInterval(beat)
      if (child.pid) runners.delete(child.pid)
      getProfile(profileId).then((cur) => {
        if (cur?.host === HOST && cur.pid === child.pid) releaseProfile(profileId, HOST)
      })
    }
    child.on("exit", settle)
    child.on("error", settle)
    return { ok: true }
  } catch (e) {
    await releaseProfile(profileId, HOST)
    return { ok: false, error: `Couldn't start the browser: ${(e as Error).message}` }
  }
}

export async function stopProfile(profileId: number): Promise<{ ok: boolean; error?: string }> {
  const p = await getProfile(profileId)
  if (!p || !p.host) return { ok: false, error: "Profile is not running" }
  if (p.host !== HOST) return { ok: false, error: inUseMessage(p) + ". Only that computer can close it." }
  if (p.pid) {
    const pid = p.pid
    // 1. Ask the browser to close itself cleanly (saves its session, no
    //    "didn't shut down correctly" next time).
    const child = runners.get(pid)
    let exited = !alive(pid)
    if (!exited && child?.connected) {
      try { child.send({ type: "close" }) } catch { /* channel gone */ }
      const deadline = Date.now() + GRACEFUL_STOP_MS
      while (Date.now() < deadline && alive(pid)) await new Promise((r) => setTimeout(r, 250))
      exited = !alive(pid)
    }
    // 2. Didn't close (or we have no channel to it): kill the runner AND its
    //    Chromium tree. On Windows a plain kill orphans the browser — taskkill
    //    /T kills the tree. Elsewhere SIGTERM lets the runner close cleanly.
    if (!exited) {
      if (process.platform === "win32") {
        execFile("taskkill", ["/PID", String(pid), "/T", "/F"], () => {})
      } else {
        try {
          process.kill(pid, "SIGTERM")
        } catch {
          /* already gone */
        }
      }
    }
  }
  await releaseProfile(profileId, HOST)
  return { ok: true }
}
