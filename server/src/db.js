const fs = require('node:fs')
const path = require('node:path')
const { Pool } = require('pg')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
})

const MIGRATIONS_DIR = path.join(__dirname, '../migrations')
// Verrou consultatif : évite que deux instances migrent la base en même temps.
const MIGRATION_LOCK_ID = 726_501

function listMigrations() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort()
}

// Applique, dans l'ordre, les migrations de `server/migrations` pas encore enregistrées
// dans `schema_migrations`. Chaque migration s'exécute dans sa propre transaction.
async function initializeDatabase() {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID])
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
    const { rows } = await client.query('SELECT name FROM schema_migrations')
    const applied = new Set(rows.map((row) => row.name))

    for (const file of listMigrations()) {
      if (applied.has(file)) continue
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
      try {
        await client.query('BEGIN')
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations(name) VALUES($1)', [file])
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        error.message = `Migration ${file} : ${error.message}`
        throw error
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]).catch(() => {})
    client.release()
  }
}

// Exécute `work(client)` dans une transaction : COMMIT si elle réussit, ROLLBACK sinon.
async function withTransaction(work) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

module.exports = { pool, initializeDatabase, withTransaction }
