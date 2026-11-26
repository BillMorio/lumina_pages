// Full logical backup of the Lumina Threads Postgres DB (Render) to local JSON.
//
// Why this exists instead of pg_dump: operators' machines don't reliably have
// Postgres client tools installed, but every machine that can run the app has
// the `pg` driver. This dumps every table in the public schema — column types
// included — into data/backups/<timestamp>/, which is gitignored (the dump
// contains account passwords, 2FA secrets, and proxy credentials).
//
//   node --env-file=.env.local scripts/backup-db.mjs
//
// Restore with scripts/restore-db.mjs (see that file's header — it is
// deliberately not automatic).
import { Pool } from "pg"
import fs from "node:fs"
import path from "node:path"

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Run with: node --env-file=.env.local scripts/backup-db.mjs")
  process.exit(1)
}

// Dump raw text for everything. Timestamps/JSON come back as the exact strings
// Postgres holds, so a restore round-trips without a driver-side parser
// silently reinterpreting a timezone.
const pool = new Pool({ connectionString: process.env.DATABASE_URL })

const stamp = new Date().toISOString().replace(/[:.]/g, "-")
const outDir = path.join(process.cwd(), "data", "backups", stamp)
fs.mkdirSync(outDir, { recursive: true })

const client = await pool.connect()
try {
  const { rows: tables } = await client.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
  )

  const manifest = {
    takenAt: new Date().toISOString(),
    // Host only — never write the full connection string (it carries the password).
    host: new URL(process.env.DATABASE_URL).host,
    database: new URL(process.env.DATABASE_URL).pathname.replace(/^\//, ""),
    tables: {},
  }

  for (const { table_name: table } of tables) {
    const { rows: columns } = await client.query(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position`,
      [table],
    )
    // Quoted identifier so a table named e.g. "user" can't break the query.
    const { rows } = await client.query(`SELECT * FROM "${table}"`)
    const { rows: seqRows } = await client.query(
      `SELECT pg_get_serial_sequence($1, 'id') AS seq`,
      [table],
    ).catch(() => ({ rows: [{ seq: null }] }))
    let lastValue = null
    if (seqRows[0]?.seq) {
      const { rows: lv } = await client.query(`SELECT last_value, is_called FROM ${seqRows[0].seq}`)
      lastValue = lv[0] ?? null
    }

    fs.writeFileSync(
      path.join(outDir, `${table}.json`),
      JSON.stringify({ table, columns, sequence: seqRows[0]?.seq ?? null, lastValue, rows }, null, 2),
    )
    manifest.tables[table] = { rowCount: rows.length, columns: columns.map((c) => c.column_name) }
    console.log(`  ${table.padEnd(16)} ${String(rows.length).padStart(6)} rows`)
  }

  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2))
  console.log(`\nBackup written to data/backups/${stamp}`)
  console.log(`Tables: ${Object.keys(manifest.tables).join(", ")}`)
} finally {
  client.release()
  await pool.end()
}
