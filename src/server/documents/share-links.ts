import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { ShareLinkSummary } from "@/lib/types";
import { assertCan } from "@/server/auth/policy";
import type { Database } from "@/server/db/client";
import { previewHtml } from "@/server/documents/preview";
import { ApiError, notFound } from "@/server/http/errors";
import { readDiskFile } from "@/server/storage/disk";

export const LINK_DURATIONS = {
  "15m": 15,
  "1h": 60,
  "24h": 24 * 60,
} as const;

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createShareLink(
  db: Database,
  userId: string,
  documentId: string,
  durationMinutes: number,
  now = new Date(),
) {
  await assertCan(db, userId, "documents:links", documentId, "Only the owner or an admin can create temporary links.");
  const doc = await db.domain.Document.findById(documentId).lean();
  if (!doc) throw notFound();
  if (doc.deletedAt) throw new ApiError(409, "Restore this document from trash before sharing a link.");
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > 60 * 24 * 30) {
    throw new ApiError(400, "Choose a valid link duration.");
  }

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashShareToken(rawToken);
  const id = randomUUID();
  const expiresAt = new Date(now.getTime() + durationMinutes * 60_000);
  await db.domain.ShareLink.create({
    _id: id,
    documentId,
    tokenHash,
    createdBy: userId,
    expiresAt,
    revokedAt: null,
  });
  return {
    id,
    token: rawToken,
    url: `/share/${rawToken}`,
    expiresAt: expiresAt.toISOString(),
    createdAt: now.toISOString(),
  };
}

export async function listShareLinks(db: Database, userId: string, documentId: string, now = new Date()): Promise<ShareLinkSummary[]> {
  await assertCan(db, userId, "documents:links", documentId, "Only the owner or an admin can view temporary links.");
  const rows = await db.domain.ShareLink.find({
    documentId,
    revokedAt: null,
    expiresAt: { $gt: now },
  }).sort({ createdAt: -1 }).lean();
  const users = await db.domain.User.find({ _id: { $in: rows.map((r) => r.createdBy) } }).lean();
  const names = new Map(users.map((u) => [u._id, u.name]));
  return rows.map((row) => ({
    id: row._id,
    expiresAt: new Date(row.expiresAt).toISOString(),
    createdAt: new Date(row.createdAt).toISOString(),
    createdByName: names.get(row.createdBy) ?? "Unknown",
    revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null,
  }));
}

export async function revokeShareLink(db: Database, userId: string, documentId: string, linkId: string): Promise<void> {
  await assertCan(db, userId, "documents:links", documentId, "Only the owner or an admin can revoke temporary links.");
  const updated = await db.domain.ShareLink.findOneAndUpdate(
    { _id: linkId, documentId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
  if (!updated) throw notFound();
}

export async function resolvePublicShareLink(db: Database, rawToken: string, now = new Date()) {
  if (!rawToken || rawToken.length < 16) throw notFound();
  const tokenHash = hashShareToken(rawToken);
  const link = await db.domain.ShareLink.findOne({ tokenHash }).lean();
  if (!link) throw notFound();
  if (link.revokedAt || new Date(link.expiresAt) <= now) {
    throw new ApiError(410, "Link expired");
  }
  const doc = await db.domain.Document.findById(link.documentId).lean();
  if (!doc || doc.deletedAt) {
    throw new ApiError(410, "Link expired");
  }
  const owner = await db.domain.User.findById(doc.ownerId).lean();
  const kind = doc.kind ?? "rich";

  let textContent: string | undefined;
  if (kind === "file" && (doc.fileType === "txt" || doc.fileType === "csv")) {
    const latest = await db.domain.Version.findOne({ documentId: doc._id }).sort({ number: -1 }).lean();
    if (latest) {
      const data = await readDiskFile(db.name, latest.storageKey);
      textContent = data.toString("utf-8").slice(0, 100_000);
    }
  }

  return {
    title: doc.title,
    kind,
    fileType: doc.fileType,
    filename: doc.filename,
    size: doc.size,
    ownerName: owner?.name ?? "Owner",
    updatedAt: new Date(doc.updatedAt).toISOString(),
    expiresAt: new Date(link.expiresAt).toISOString(),
    html: kind === "rich" ? previewHtml(doc.content) : undefined,
    textContent,
  };
}

export async function readPublicShareFile(db: Database, rawToken: string, now = new Date()) {
  if (!rawToken || rawToken.length < 16) throw notFound();
  const tokenHash = hashShareToken(rawToken);
  const link = await db.domain.ShareLink.findOne({ tokenHash }).lean();
  if (!link) throw notFound();
  if (link.revokedAt || new Date(link.expiresAt) <= now) {
    throw new ApiError(410, "Link expired");
  }
  const doc = await db.domain.Document.findById(link.documentId).lean();
  if (!doc || doc.deletedAt || doc.kind !== "file") {
    throw new ApiError(410, "Link expired");
  }
  const latest = await db.domain.Version.findOne({ documentId: doc._id }).sort({ number: -1 }).lean();
  if (!latest) throw notFound();
  const data = await readDiskFile(db.name, latest.storageKey);
  return { filename: latest.filename, mimeType: latest.mimeType, data };
}
