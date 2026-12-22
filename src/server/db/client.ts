import mongoose, { type Connection } from "mongoose";
import { randomUUID } from "node:crypto";
import { registerModels, type Models } from "./models";
import { seedDocuments } from "./seed";

export type Database = Connection & { domain: Models };
export type Queryable = Database;

let memoryUri: Promise<string> | undefined;
async function testUri() {
  if (!memoryUri) memoryUri = (async () => {
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    const server = await MongoMemoryServer.create();
    return server.getUri();
  })();
  return memoryUri;
}

export async function createDatabase(options: { url?: string; dataDir?: string; dbName?: string } = {}): Promise<Database> {
  const url = options.url ?? process.env.MONGODB_URI ?? await testUri();
  const connection = await mongoose.createConnection(url, {
    dbName: options.dbName ?? `secure_docs_${randomUUID().replaceAll("-", "")}`,
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  const db = connection as Database;
  db.domain = registerModels(connection);
  await Promise.all(Object.values(db.domain).map((model) => model.init()));
  await seedDocuments(db);
  return db;
}

const globalStore = globalThis as unknown as { secureDocDb?: Promise<Database> };
export function getDatabase(): Promise<Database> {
  if (!globalStore.secureDocDb) {
    const url = process.env.MONGODB_URI;
    if (!url && process.env.NODE_ENV === "production") throw new Error("MONGODB_URI must be set in production.");
    globalStore.secureDocDb = createDatabase({ url, dbName: process.env.MONGODB_DB ?? "secure-doc-workspace" });
    globalStore.secureDocDb.catch(() => { globalStore.secureDocDb = undefined; });
  }
  return globalStore.secureDocDb;
}
