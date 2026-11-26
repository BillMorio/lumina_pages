# Lumina Threads

A **local-first anti-detect browser for creating, warming and running Reddit accounts** — the
Reddit-only sibling of Lumina Pages, with a Reddit-style skin.

Two things to manage:

- **Profiles** — one browser each, with its **own device fingerprint** (graphics card, CPU,
  memory, canvas + audio) and its own cookies/storage, so two profiles on the same computer look
  like two different machines. Only the name is required; the Reddit login can be added later.
- **IPs** — the proxies. Hook profiles to an IP from either side. **A profile never starts without
  an IP**, and every launch checks the browser really exits on that IP before opening Reddit.

Every operator runs the app on their own machine; a shared **Render Postgres** database keeps the
team's IPs, profiles and activity in sync.

## What's in it

- [x] Profiles page (first in the sidebar) and IPs page, hooking in both directions
- [x] Per-profile device fingerprint, stable across launches; WebRTC can't leak the real IP
- [x] Hard rule: no IP, no start — plus the egress-IP guard
- [x] **IP check** on every launch (shown in the window before Reddit opens) and a Test button; IP cards show when each was last confirmed working
- [x] **One computer at a time** — a profile open on someone else's computer shows "In use" and can't be opened twice
- [x] **Health check** — karma, account age, verified email, active / shadowbanned / suspended
- [x] Subreddit chips, session cookie import, projects, multi-operator login, activity + session log
- [x] Warnings wherever several profiles share one IP

## Run

```bash
npm install                  # also downloads Chromium
cp .env.example .env.local   # DATABASE_URL = Render external connection string
npm run dev                  # http://localhost:3001
```

Port **3001**, so it can run next to Lumina Pages (3000). Stop it by killing the process tree on
port 3001 (`taskkill /PID <pid> /T /F` on Windows) — stopping only the npm task can leave a
half-dead Next.js server behind.

**Database access:** the Render database only accepts connections from IPs on its allow-list
(Render dashboard → `lumina-reddit-db` → Networking). Add each operator's public IP there, or the
app will fail with "Connection terminated unexpectedly".

See `HANDOFF.md` for architecture, decisions and gotchas.
