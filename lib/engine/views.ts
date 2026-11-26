// What the API sends to the browser for profiles and IPs. Strips the raw
// cookie blob and pid bookkeeping, and adds the joined/derived fields the
// pages need (running flag, the IP a profile is on, its device summary).
import { listProfiles, listIps, getProfile, type Profile, type Ip } from "./store"
import { runningIds, HOST } from "./manager"
import { parseDevice, deviceSummary } from "./fingerprints"

export type IpRef = { id: number; name: string; proxy_server: string; timezone: string | null }

export type ProfileView = Omit<Profile, "cookies_json" | "pid" | "fingerprint_json"> & {
  running: boolean
  // Open on the computer making this request (only it can Stop the profile).
  onThisComputer: boolean
  hasCookies: boolean
  device: string
  ip: IpRef | null
}

export type IpView = Ip & {
  profiles: { id: number; name: string; username: string | null; running: boolean; project_id: number | null }[]
}

function ipRef(ip: Ip): IpRef {
  return { id: ip.id, name: ip.name, proxy_server: ip.proxy_server, timezone: ip.timezone }
}

export function toProfileView(p: Profile, live: Set<number>, ipsById: Map<number, Ip>): ProfileView {
  const { cookies_json, pid, fingerprint_json, ...rest } = p
  const ip = p.ip_id != null ? ipsById.get(p.ip_id) : undefined
  return {
    ...rest,
    running: live.has(p.id),
    onThisComputer: live.has(p.id) && p.host === HOST,
    hasCookies: !!cookies_json,
    device: deviceSummary(p.fingerprint_preset, parseDevice(fingerprint_json)),
    ip: ip ? ipRef(ip) : null,
  }
}

export async function profileViews(): Promise<ProfileView[]> {
  const live = await runningIds() // frees dead locks first, so the rows below are current
  const [profiles, ips] = await Promise.all([listProfiles(), listIps()])
  const ipsById = new Map(ips.map((i) => [i.id, i]))
  const liveSet = new Set(live)
  return profiles.map((p) => toProfileView(p, liveSet, ipsById))
}

export async function profileView(id: number): Promise<ProfileView | null> {
  const live = await runningIds()
  const p = await getProfile(id)
  if (!p) return null
  const ips = await listIps()
  return toProfileView(p, new Set(live), new Map(ips.map((i) => [i.id, i])))
}

export async function ipViews(): Promise<IpView[]> {
  const live = await runningIds()
  const [ips, profiles] = await Promise.all([listIps(), listProfiles()])
  const liveSet = new Set(live)
  return ips.map((ip) => ({
    ...ip,
    profiles: profiles
      .filter((p) => p.ip_id === ip.id)
      .map((p) => ({ id: p.id, name: p.name, username: p.username, running: liveSet.has(p.id), project_id: p.project_id })),
  }))
}
