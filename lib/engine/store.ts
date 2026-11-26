// Postgres-backed store (Render Postgres for Lumina Threads). Two entities:
//   IP      = a proxy (server + credentials + the timezone of where it exits).
//             Nothing else — it is just the network address a browser uses.
//   Profile = one browser identity: a name, its OWN generated device
//             fingerprint (cores, memory, GPU, canvas/audio noise seed), its own
//             persistent Chromium storage, and optionally a Reddit login +
//             session cookies. A profile is hooked to ONE IP and can't be
//             started without one. Several profiles can share an IP (the UI warns).
// Shared across every operator's machine via DATABASE_URL — the team sees the
// same IPs/profiles. What does NOT sync: each profile's Chromium user-data-dir,
// a local folder (data/.browser-profiles/{id}/) on whichever machine launches
// it — see browser_profiles.host, checked in lib/engine/manager.ts, which keeps
// run-state correct across machines sharing this DB.
import { Pool, types } from "pg"
import path from "node:path"
import fs from "node:fs"

// pg returns timestamptz as a JS Date by default; the rest of the app treats
// created_at/last_used_at/etc as ISO strings (see the timeAgo() helpers), so
// normalize at the driver level instead of touching every call site.
types.setTypeParser(1114, (v) => new Date(v + "Z").toISOString()) // timestamp (no tz) — treat as UTC
types.setTypeParser(1184, (v) => new Date(v).toISOString()) // timestamptz

const DATA_DIR = path.join(process.cwd(), "data")
fs.mkdirSync(DATA_DIR, { recursive: true })
export const BROWSER_PROFILES_DIR = path.join(DATA_DIR, ".browser-profiles")
fs.mkdirSync(BROWSER_PROFILES_DIR, { recursive: true })

export type Ip = {
  id: number
  name: string
  proxy_server: string
  proxy_username: string | null
  proxy_password: string | null
  timezone: string | null // IANA zone of where the proxy exits, e.g. America/Denver
  notes: string | null
  // Last time this IP was confirmed working — by the Test button, or by a
  // profile launch passing its IP check (which is the same check, for real).
  last_tested_at: string | null
  last_test_ok: boolean | null
  last_test_ip: string | null // the address it actually exited on
  last_test_detail: string | null
  last_test_source: string | null // "test" | "launch · <profile name>"
  created_at: string
}

export type IpInput = {
  name: string
  proxy_server: string
  proxy_username?: string | null
  proxy_password?: string | null
  timezone?: string | null
  notes?: string | null
}

// A client/campaign a profile is worked for.
export type Project = {
  id: number
  name: string
  color: string
  notes: string | null
  created_at: string
}

export type ProjectInput = {
  name: string
  color?: string
  notes?: string | null
}

export type Profile = {
  id: number
  name: string
  ip_id: number | null
  project_id: number | null
  fingerprint_preset: string // OS + locale base, see fingerprints.ts
  fingerprint_json: string // this profile's own generated device (Device in fingerprints.ts)
  timezone_override: string | null // otherwise the IP's timezone, otherwise the preset's
  // Reddit login — all optional; a profile can exist before its account does.
  username: string | null
  password: string | null
  email: string | null
  twofa: string | null
  notes: string | null
  subreddits: string | null
  cookies_json: string | null // imported session snapshot, shared via the DB
  status: string // "idle" | "starting" | "running"
  pid: number | null // OS pid of the running browser runner, meaningful only on `host`
  // While in use: the computer it's open on. A profile can only be open on
  // one computer at a time — `host` is the lock (see claimProfile).
  host: string | null
  heartbeat_at: string | null // refreshed every 30s by the computer running it; a stale beat frees the lock
  last_used_by: string | null // operator who last opened it
  last_host: string | null // computer it was last opened on
  // Written by the health check (lib/engine/reddit.ts).
  reddit_status: string | null // null (never checked) | "active" | "shadowbanned" | "suspended" | "not_found" | "blocked"
  link_karma: number | null
  comment_karma: number | null
  reddit_created_at: string | null
  email_verified: boolean | null
  status_checked_at: string | null
  created_at: string
  last_used_at: string | null
}

export type ProfileInput = {
  name: string
  ip_id?: number | null
  project_id?: number | null
  fingerprint_preset?: string
  fingerprint_json?: string
  timezone_override?: string | null
  username?: string | null
  password?: string | null
  email?: string | null
  twofa?: string | null
  notes?: string | null
  subreddits?: string | null
}

export type RedditCheck = {
  reddit_status: string
  link_karma?: number | null
  comment_karma?: number | null
  reddit_created_at?: string | null
  email_verified?: boolean | null
}

export type User = {
  id: number
  username: string
  password_hash: string
  role: string // "admin" | "operator"
  created_at: string
}

export type LoginSession = {
  id: number
  user_id: number
  token_hash: string
  created_at: string
  last_seen_at: string
  ended_at: string | null
}

export type ActivityEntry = {
  id: number
  user_id: number | null
  username: string | null
  action: string
  target_type: string | null
  target_id: number | null
  meta: string | null
  created_at: string
}

// A launched-browser session for one profile, derived by pairing its
// profile.launch/profile.stop activity rows.
export type BrowserSession = {
  profileId: number
  profileName: string | null
  username: string | null
  ipName: string | null
  launchedByUsername: string | null
  startedAt: string
  endedAt: string | null
  durationSeconds: number | null
}

// Singleton pool, surviving Next.js dev hot-reloads via globalThis.
declare global {
  // eslint-disable-next-line no-var
  var __luminaPgPool: Pool | undefined
}
function pool(): Pool {
  if (!global.__luminaPgPool) {
    global.__luminaPgPool = new Pool({ connectionString: process.env.DATABASE_URL })
  }
  return global.__luminaPgPool
}

async function q<T = unknown>(text: string, params: unknown[] = []): Promise<T[]> {
  await ready()
  const res = await pool().query(text, params)
  return res.rows as T[]
}
async function q1<T = unknown>(text: string, params: unknown[] = []): Promise<T | undefined> {
  const rows = await q<T>(text, params)
  return rows[0]
}

let _ready: Promise<void> | null = null
function ready(): Promise<void> {
  // Don't cache a failure — a DB that was briefly unreachable shouldn't need a
  // server restart once it's back.
  if (!_ready) _ready = ensureSchema().catch((e) => { _ready = null; throw e })
  return _ready
}
async function ensureSchema(): Promise<void> {
  const p = pool()
  await p.query(`
    CREATE TABLE IF NOT EXISTS projects (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#6366f1',
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)
  await p.query(`CREATE UNIQUE INDEX IF NOT EXISTS projects_name_lower_idx ON projects (lower(name));`)
  await p.query(`
    CREATE TABLE IF NOT EXISTS ips (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      proxy_server TEXT NOT NULL,
      proxy_username TEXT,
      proxy_password TEXT,
      timezone TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)
  // One-time carry-over from the first build, where the "profiles" table held
  // the IPs. Only runs while ips is still empty, and only copies rows that had
  // a proxy (an IP without a proxy is the home IP, which this app never uses).
  const legacy = await p.query(`SELECT to_regclass('public.profiles') IS NOT NULL AS has`)
  if (legacy.rows[0]?.has) {
    await p.query(`
      INSERT INTO ips (name, proxy_server, proxy_username, proxy_password, timezone, notes, created_at)
      SELECT name, proxy_server, proxy_username, proxy_password, timezone_override, notes, created_at
      FROM profiles
      WHERE proxy_server IS NOT NULL AND proxy_server <> ''
        AND NOT EXISTS (SELECT 1 FROM ips)
      ORDER BY id
    `)
  }
  // ON DELETE SET NULL: deleting an IP unhooks its profiles (they then can't
  // start until given a new IP) — it never deletes a profile or its session.
  await p.query(`
    CREATE TABLE IF NOT EXISTS browser_profiles (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      ip_id INTEGER REFERENCES ips(id) ON DELETE SET NULL,
      project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
      fingerprint_preset TEXT NOT NULL DEFAULT 'us-win',
      fingerprint_json TEXT NOT NULL,
      timezone_override TEXT,
      username TEXT,
      password TEXT,
      email TEXT,
      twofa TEXT,
      notes TEXT,
      subreddits TEXT,
      cookies_json TEXT,
      status TEXT NOT NULL DEFAULT 'idle',
      pid INTEGER,
      host TEXT,
      reddit_status TEXT,
      link_karma INTEGER,
      comment_karma INTEGER,
      reddit_created_at TIMESTAMPTZ,
      email_verified BOOLEAN,
      status_checked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_used_at TIMESTAMPTZ
    );
  `)
  await p.query(`
    ALTER TABLE browser_profiles
      ADD COLUMN IF NOT EXISTS heartbeat_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS last_used_by TEXT,
      ADD COLUMN IF NOT EXISTS last_host TEXT;
  `)
  await p.query(`
    ALTER TABLE ips
      ADD COLUMN IF NOT EXISTS last_tested_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS last_test_ok BOOLEAN,
      ADD COLUMN IF NOT EXISTS last_test_ip TEXT,
      ADD COLUMN IF NOT EXISTS last_test_detail TEXT,
      ADD COLUMN IF NOT EXISTS last_test_source TEXT;
  `)
  await p.query(`CREATE INDEX IF NOT EXISTS browser_profiles_ip_id_idx ON browser_profiles (ip_id);`)
  await p.query(`CREATE INDEX IF NOT EXISTS browser_profiles_project_id_idx ON browser_profiles (project_id);`)
  await p.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'operator',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)
  await p.query(`
    CREATE TABLE IF NOT EXISTS login_sessions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ended_at TIMESTAMPTZ
    );
  `)
  await p.query(`
    CREATE TABLE IF NOT EXISTS activity_log (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id INTEGER,
      meta TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `)
}

function buildUpdate(table: string, id: number, patch: Record<string, unknown>, allowed: readonly string[]) {
  const sets: string[] = []
  const params: unknown[] = []
  for (const key of allowed) {
    const v = patch[key]
    if (v === undefined) continue
    params.push(v)
    sets.push(`${key} = $${params.length}`)
  }
  if (!sets.length) return null
  params.push(id)
  return { text: `UPDATE ${table} SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`, params }
}

// ── IPs ───────────────────────────────────────────────────────────────────

export function listIps(): Promise<Ip[]> {
  return q<Ip>("SELECT * FROM ips ORDER BY created_at DESC")
}

export function getIp(id: number): Promise<Ip | undefined> {
  return q1<Ip>("SELECT * FROM ips WHERE id = $1", [id])
}

export function createIp(input: IpInput): Promise<Ip> {
  return q1<Ip>(
    `INSERT INTO ips (name, proxy_server, proxy_username, proxy_password, timezone, notes)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [input.name, input.proxy_server, input.proxy_username ?? null, input.proxy_password ?? null, input.timezone ?? null, input.notes ?? null],
  ) as Promise<Ip>
}

export async function updateIp(id: number, patch: Partial<IpInput>): Promise<Ip | undefined> {
  const u = buildUpdate("ips", id, patch, ["name", "proxy_server", "proxy_username", "proxy_password", "timezone", "notes"])
  return u ? q1<Ip>(u.text, u.params) : getIp(id)
}

export async function deleteIp(id: number): Promise<boolean> {
  const rows = await q("DELETE FROM ips WHERE id = $1 RETURNING id", [id])
  return rows.length > 0
}

export async function setIpTest(
  id: number, t: { ok: boolean; ip: string | null; detail: string; source: string },
): Promise<void> {
  await q(
    `UPDATE ips SET last_tested_at = now(), last_test_ok = $2, last_test_ip = $3, last_test_detail = $4, last_test_source = $5
     WHERE id = $1`,
    [id, t.ok, t.ip, t.detail, t.source],
  )
}

// Makes exactly `profileIds` the profiles hooked to this IP: listed ones are
// moved onto it, ones currently on it but not listed are unhooked.
export async function setIpProfiles(ipId: number, profileIds: number[]): Promise<void> {
  await q("UPDATE browser_profiles SET ip_id = NULL WHERE ip_id = $1 AND NOT (id = ANY($2::int[]))", [ipId, profileIds])
  if (profileIds.length) await q("UPDATE browser_profiles SET ip_id = $1 WHERE id = ANY($2::int[])", [ipId, profileIds])
}

// ── Projects ──────────────────────────────────────────────────────────────

export function listProjects(): Promise<Project[]> {
  return q<Project>("SELECT * FROM projects ORDER BY name ASC")
}

// Profile counts per project, for the filter's "(n)" labels.
export async function projectAccountCounts(): Promise<Record<string, number>> {
  const rows = await q<{ project_id: number | null; n: string }>(
    "SELECT project_id, COUNT(*) as n FROM browser_profiles GROUP BY project_id",
  )
  const out: Record<string, number> = {}
  for (const r of rows) out[r.project_id === null ? "none" : String(r.project_id)] = Number(r.n)
  return out
}

export function getProject(id: number): Promise<Project | undefined> {
  return q1<Project>("SELECT * FROM projects WHERE id = $1", [id])
}

export function findProjectByName(name: string): Promise<Project | undefined> {
  return q1<Project>("SELECT * FROM projects WHERE lower(name) = lower($1)", [name])
}

export function createProject(input: ProjectInput): Promise<Project> {
  return q1<Project>(
    "INSERT INTO projects (name, color, notes) VALUES ($1, $2, $3) RETURNING *",
    [input.name, input.color ?? "#6366f1", input.notes ?? null],
  ) as Promise<Project>
}

export async function updateProject(id: number, patch: Partial<ProjectInput>): Promise<Project | undefined> {
  const u = buildUpdate("projects", id, patch, ["name", "color", "notes"])
  return u ? q1<Project>(u.text, u.params) : getProject(id)
}

// Deletes the project only; its profiles fall back to Unassigned.
export async function deleteProject(id: number): Promise<boolean> {
  const rows = await q("DELETE FROM projects WHERE id = $1 RETURNING id", [id])
  return rows.length > 0
}

// ── Profiles ──────────────────────────────────────────────────────────────

export function listProfiles(): Promise<Profile[]> {
  return q<Profile>("SELECT * FROM browser_profiles ORDER BY created_at DESC")
}

export function listProfilesOnIp(ipId: number): Promise<Profile[]> {
  return q<Profile>("SELECT * FROM browser_profiles WHERE ip_id = $1 ORDER BY created_at ASC", [ipId])
}

export function getProfile(id: number): Promise<Profile | undefined> {
  return q1<Profile>("SELECT * FROM browser_profiles WHERE id = $1", [id])
}

export function createProfile(input: ProfileInput & { fingerprint_json: string }): Promise<Profile> {
  return q1<Profile>(
    `INSERT INTO browser_profiles
       (name, ip_id, project_id, fingerprint_preset, fingerprint_json, timezone_override,
        username, password, email, twofa, notes, subreddits)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
    [
      input.name, input.ip_id ?? null, input.project_id ?? null, input.fingerprint_preset ?? "us-win",
      input.fingerprint_json, input.timezone_override ?? null, input.username ?? null, input.password ?? null,
      input.email ?? null, input.twofa ?? null, input.notes ?? null, input.subreddits ?? null,
    ],
  ) as Promise<Profile>
}

export async function updateProfile(
  id: number,
  patch: Partial<ProfileInput> & { status?: string; last_used_at?: string; pid?: number | null; host?: string | null },
): Promise<Profile | undefined> {
  const u = buildUpdate("browser_profiles", id, patch, [
    "name", "ip_id", "project_id", "fingerprint_preset", "fingerprint_json", "timezone_override",
    "username", "password", "email", "twofa", "notes", "subreddits",
    "status", "last_used_at", "pid", "host",
  ])
  return u ? q1<Profile>(u.text, u.params) : getProfile(id)
}

// Atomically takes the "open on this computer" lock. Only succeeds if no
// computer holds it, so two people clicking Launch at the same moment can't
// both open the profile.
export function claimProfile(id: number, host: string, by: string): Promise<Profile | undefined> {
  return q1<Profile>(
    `UPDATE browser_profiles
       SET status = 'starting', pid = NULL, host = $2, heartbeat_at = now(),
           last_used_by = $3, last_host = $2, last_used_at = now()
     WHERE id = $1 AND host IS NULL
     RETURNING *`,
    [id, host, by],
  )
}

export async function heartbeat(id: number, host: string): Promise<void> {
  await q("UPDATE browser_profiles SET heartbeat_at = now() WHERE id = $1 AND host = $2", [id, host])
}

// Frees the lock — only if `host` still holds it (never clobbers another
// computer's newer session).
export async function releaseProfile(id: number, host: string): Promise<void> {
  await q("UPDATE browser_profiles SET status = 'idle', pid = NULL, host = NULL WHERE id = $1 AND host = $2", [id, host])
}

export async function setProfileCookies(id: number, raw: unknown): Promise<void> {
  await q("UPDATE browser_profiles SET cookies_json = $1 WHERE id = $2", [JSON.stringify(raw), id])
}

export async function clearProfileCookies(id: number): Promise<void> {
  await q("UPDATE browser_profiles SET cookies_json = NULL WHERE id = $1", [id])
}

export async function setRedditCheck(id: number, c: RedditCheck): Promise<Profile | undefined> {
  // A blocked/failed check only updates the status + timestamp — it must not
  // wipe the last known karma/age with nulls.
  return q1<Profile>(
    `UPDATE browser_profiles SET
       reddit_status = $1,
       link_karma = COALESCE($2, link_karma),
       comment_karma = COALESCE($3, comment_karma),
       reddit_created_at = COALESCE($4, reddit_created_at),
       email_verified = COALESCE($5, email_verified),
       status_checked_at = now()
     WHERE id = $6 RETURNING *`,
    [c.reddit_status, c.link_karma ?? null, c.comment_karma ?? null, c.reddit_created_at ?? null, c.email_verified ?? null, id],
  )
}

export async function deleteProfile(id: number): Promise<boolean> {
  const rows = await q("DELETE FROM browser_profiles WHERE id = $1 RETURNING id", [id])
  try {
    fs.rmSync(path.join(BROWSER_PROFILES_DIR, String(id)), { recursive: true, force: true })
  } catch {
    /* nothing to clean up */
  }
  return rows.length > 0
}

export function profileDir(id: number): string {
  const dir = path.join(BROWSER_PROFILES_DIR, String(id))
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

// ── Users / sessions / activity ─────────────────────────────────────────────

export function listUsers(): Promise<User[]> {
  return q<User>("SELECT * FROM users ORDER BY created_at ASC")
}

export function getUserByUsername(username: string): Promise<User | undefined> {
  return q1<User>("SELECT * FROM users WHERE username = $1", [username])
}

export function createUserWithHash(username: string, passwordHash: string, role: string): Promise<User> {
  return q1<User>(
    "INSERT INTO users (username, password_hash, role) VALUES ($1, $2, $3) RETURNING *",
    [username, passwordHash, role],
  ) as Promise<User>
}

export function createLoginSession(userId: number, tokenHash: string): Promise<LoginSession> {
  return q1<LoginSession>(
    "INSERT INTO login_sessions (user_id, token_hash) VALUES ($1, $2) RETURNING *",
    [userId, tokenHash],
  ) as Promise<LoginSession>
}

export function findActiveSession(tokenHash: string): Promise<(LoginSession & { username: string; role: string }) | undefined> {
  return q1<LoginSession & { username: string; role: string }>(
    `SELECT ls.*, u.username, u.role FROM login_sessions ls
     JOIN users u ON u.id = ls.user_id
     WHERE ls.token_hash = $1 AND ls.ended_at IS NULL`,
    [tokenHash],
  )
}

export async function touchSession(tokenHash: string): Promise<void> {
  await q("UPDATE login_sessions SET last_seen_at = now() WHERE token_hash = $1 AND ended_at IS NULL", [tokenHash])
}

export async function endSession(tokenHash: string): Promise<void> {
  await q("UPDATE login_sessions SET ended_at = now() WHERE token_hash = $1", [tokenHash])
}

export async function logActivity(
  userId: number | null, action: string, targetType?: string, targetId?: number, meta?: Record<string, unknown>,
): Promise<void> {
  await q(
    `INSERT INTO activity_log (user_id, action, target_type, target_id, meta) VALUES ($1, $2, $3, $4, $5)`,
    [userId, action, targetType ?? null, targetId ?? null, meta ? JSON.stringify(meta) : null],
  )
}

export function listActivity(limit = 200): Promise<ActivityEntry[]> {
  return q<ActivityEntry>(
    `SELECT al.*, u.username FROM activity_log al LEFT JOIN users u ON u.id = al.user_id ORDER BY al.created_at DESC LIMIT $1`,
    [limit],
  )
}

// Pairs each profile.launch with the profile.stop that follows it into a
// browser-session row. A launch with no matching stop yet is still-running.
// Reads meta captured at launch/stop time, so sessions stay intact even if the
// profile or IP is later renamed or deleted.
export async function listBrowserSessions(limit = 200): Promise<BrowserSession[]> {
  const rows = await q<Omit<ActivityEntry, "meta"> & { meta: string | null; actor: string | null }>(
    `SELECT al.*, u.username as actor FROM activity_log al
     LEFT JOIN users u ON u.id = al.user_id
     WHERE al.action IN ('profile.launch', 'profile.stop')
     ORDER BY al.created_at ASC`,
  )

  type Open = Omit<ActivityEntry, "meta"> & { actor: string | null; meta: Record<string, unknown> }
  const open = new Map<number, Open>()
  const sessions: BrowserSession[] = []
  const str = (v: unknown) => (v == null ? null : String(v))

  for (const row of rows) {
    const meta = (row.meta ? JSON.parse(row.meta) : {}) as Record<string, unknown>
    const profileId = row.target_id as number
    if (row.action === "profile.launch") {
      open.set(profileId, { ...row, meta })
    } else {
      const start = open.get(profileId)
      open.delete(profileId)
      sessions.push({
        profileId,
        profileName: str(meta.name ?? start?.meta.name),
        username: str(meta.username ?? start?.meta.username),
        ipName: str(meta.ipName ?? start?.meta.ipName),
        launchedByUsername: start?.actor ?? null,
        startedAt: start?.created_at ?? row.created_at,
        endedAt: row.created_at,
        durationSeconds: typeof meta.durationSeconds === "number" ? meta.durationSeconds : null,
      })
    }
  }
  for (const start of open.values()) {
    sessions.push({
      profileId: start.target_id as number,
      profileName: str(start.meta.name),
      username: str(start.meta.username),
      ipName: str(start.meta.ipName),
      launchedByUsername: start.actor,
      startedAt: start.created_at,
      endedAt: null,
      durationSeconds: null,
    })
  }

  sessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  return sessions.slice(0, limit)
}
