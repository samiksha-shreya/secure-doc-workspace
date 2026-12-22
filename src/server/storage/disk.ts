import { mkdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

function storageBase(dbName: string): string {
  const configured = process.env.UPLOAD_DIR ?? process.env.FILE_STORAGE_DIR;
  const base = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), ".data", "uploads");
  const safeDb = dbName.replace(/[^a-zA-Z0-9_-]/g, "_");
  return path.resolve(base, safeDb);
}

function resolveKey(dbName: string, storageKey: string): string {
  const root = storageBase(dbName);
  const full = path.resolve(root, storageKey);
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new Error("Invalid storage path.");
  }
  return full;
}

export function makeStorageKey(documentId: string, versionId: string, filename: string): string {
  const base = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "file";
  return path.join(documentId, `${versionId}-${base}`);
}

/** Writes file bytes atomically via a temporary file in the target folder so partial writes never appear. */
export async function writeDiskFile(dbName: string, storageKey: string, data: Buffer): Promise<void> {
  const target = resolveKey(dbName, storageKey);
  const dir = path.dirname(target);
  await mkdir(dir, { recursive: true });
  const tempPath = path.join(dir, `.tmp-${randomUUID()}`);
  try {
    await writeFile(tempPath, data);
    await rename(tempPath, target);
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
}

export async function readDiskFile(dbName: string, storageKey: string): Promise<Buffer> {
  const target = resolveKey(dbName, storageKey);
  return readFile(target);
}

export async function deleteDiskFile(dbName: string, storageKey: string): Promise<void> {
  const target = resolveKey(dbName, storageKey);
  await unlink(target).catch((err: { code?: string }) => {
    if (err?.code !== "ENOENT") throw err;
  });
}

export async function deleteDocumentDiskFolder(dbName: string, documentId: string): Promise<void> {
  const dir = resolveKey(dbName, documentId);
  await rm(dir, { recursive: true, force: true });
}
