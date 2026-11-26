// Restore a scripts/backup-db.mjs dump back into Postgres.
//
// DESTRUCTIVE. This deletes the current contents of every table present in the
// dump and replaces them with the backed-up rows, then resets each table's id
// sequence so new inserts don't collide. It is deliberately gated behind an
// explicit --yes flag so it can't run by accident.
//
//   node --env-file=.env.local scripts/restore-db.mjs data/backups/<stamp>          # dry run
//   node --env-file=.env.local scripts/restore-db.mjs data/backups/<stamp> --yes    # actually restore
//
// Restore order matters (FKs): parents before children. Everything runs in one
// transaction — a failure rolls the whole thing back rather than leaving the
// shared team DB half-restored.
import { Pool } from "pg"
import fs from "node:fs"
import path from "node:path"

const dir = process.argv[2]
const confirmed = process.argv.includes("--yes")

if (!dir) {
  console.error("Usage: node --env-file=.env.local scripts/restore-db.mjs data/backups/<stamp> [--yes]")
  process.exit(1)
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.")
  process.exit(1)
}

const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"))

// Parents before children: projects/ips → browser_profiles, users → login_sessions/activity_log.
const ORDER = ["users", "projects", "ips", "browser_profiles", "profiles", "accounts", "login_sessions", "activity_log"]
const tables = Object.keys(manifest.tables).sort((a, b) => {
  const ai = ORDER.indexOf(a), bi = ORDER.indexOf(b)
  return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
})

console.log(`Backup from ${manifest.takenAt}  (host ${manifest.host})`)
for (const t of tables) console.log(`  ${t.padEnd(16)} ${String(manifest.tables[t].rowCount).padStart(6)} rows`)

if (!confirmed) {
  console.log("\nDry run. Nothing was changed. Re-run with --yes to restore for real.")
  process.exit(0)
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const client = await pool.connect()
try {
  await client.query("BEGIN")

  // Truncate children first (reverse dependency order), then load parents first.
  for (const table of [...tables].reverse()) {
    await client.query(`DELETE FROM "${table}"`)
  }

  for (const table of tables) {
    const dump = JSON.parse(fs.readFileSync(path.join(dir, `${table}.json`), "utf8"))
    if (!dump.rows.length) continue
    const cols = dump.columns.map((c) => c.column_name)
    const colList = cols.map((c) => `"${c}"`).join(", ")

    for (const row of dump.rows) {
      const params = cols.map((c) => row[c] ?? null)
      const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ")
      await client.query(`INSERT INTO "${table}" (${colList}) VALUES (${placeholders})`, params)
    }

    // Realign the id sequence past the restored rows, or the next insert
    // collides with a restored primary key.
    if (dump.sequence) {
      await client.query(`SELECT setval($1, (SELECT COALESCE(MAX(id), 1) FROM "${table}"))`, [dump.sequence])
    }
    console.log(`  restored ${table} (${dump.rows.length} rows)`)
  }

  await client.query("COMMIT")
  console.log("\nRestore complete.")
} catch (err) {
  await client.query("ROLLBACK")
  console.error("\nRestore FAILED — rolled back, database unchanged.")
  throw err
} finally {
  client.release()
  await pool.end()
}
