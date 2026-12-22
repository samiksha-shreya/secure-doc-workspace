import { mkdirSync } from "node:fs";
import { MIGRATIONS } from "./migrations";

export type Row = Record<string, unknown>;

export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Database extends Queryable {
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
}

/** Hosted Postgres, used whenever DATABASE_URL is set. */
async function connectPostgres(connectionString: string): Promise<Database> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 10_000 });
  pool.on("error", (error) => console.error("Idle Postgres client error", error));
  return {
    query: async <T>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[],
    transaction: async (work) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work({
          query: async <T>(sql: string, params: unknown[] = []) =>
            (await client.query(sql, params)).rows as T[],
        });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

/** Postgres compiled to WASM. Same SQL dialect, no install. `undefined` = in memory. */
async function connectEmbedded(dataDir?: string): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  return {
    query: async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows,
    transaction: (work) =>
      db.transaction((tx) =>
        work({
          query: async <T>(sql: string, params: unknown[] = []) => (await tx.query<T>(sql, params)).rows,
        }),
      ),
  };
}

async function schemaVersion(db: Queryable): Promise<number> {
  const [found] = await db.query<{ versioned: boolean; initial: boolean }>(
    `SELECT to_regclass('public.schema_version') IS NOT NULL AS versioned,
            to_regclass('public.schema_ready') IS NOT NULL AS initial`,
  );
  // The first release marked itself with schema_ready instead of a version number.
  if (!found.versioned) return found.initial ? 1 : 0;
  const [row] = await db.query<{ version: number }>("SELECT version FROM schema_version");
  return row.version;
}

async function migrate(db: Database) {
  if ((await schemaVersion(db)) >= MIGRATIONS.length) return;
  await db.transaction(async (tx) => {
    // Two cold starts may arrive together; the lock makes the second one wait.
    await tx.query("SELECT pg_advisory_xact_lock(718281828)");
    const current = await schemaVersion(tx);
    if (current >= MIGRATIONS.length) return;
    for (const migration of MIGRATIONS.slice(current)) await migration(tx);
    await tx.query("CREATE TABLE IF NOT EXISTS schema_version (version integer NOT NULL)");
    await tx.query("DELETE FROM schema_version");
    await tx.query("INSERT INTO schema_version (version) VALUES ($1)", [MIGRATIONS.length]);
  });
}

export async function createDatabase(options: { url?: string; dataDir?: string }): Promise<Database> {
  const db = options.url ? await connectPostgres(options.url) : await connectEmbedded(options.dataDir);
  await migrate(db);
  return db;
}

// Kept on globalThis so dev-server reloads reuse one connection.
const globalStore = globalThis as unknown as { inkwellDb?: Promise<Database> };

export function getDatabase(): Promise<Database> {
  if (!globalStore.inkwellDb) {
    const url = process.env.DATABASE_URL;
    if (!url && process.env.VERCEL) {
      throw new Error("DATABASE_URL must be set: serverless functions have no persistent disk.");
    }
    globalStore.inkwellDb = createDatabase({ url, dataDir: process.env.DATA_DIR ?? ".data/inkwell" });
    globalStore.inkwellDb.catch(() => (globalStore.inkwellDb = undefined));
  }
  return globalStore.inkwellDb;
}
