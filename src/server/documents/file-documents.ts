import { randomUUID } from "node:crypto";
import path from "node:path";
import { EMPTY_DOCUMENT } from "@/lib/editor/document-schema";
import type { DocumentFileType, FileVersionSummary, User } from "@/lib/types";
import { DOCUMENT_FILE_EXTENSIONS, MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL } from "@/lib/upload-limits";
import { assertCan } from "@/server/auth/policy";
import type { Database } from "@/server/db/client";
import { ApiError, notFound } from "@/server/http/errors";
import { deleteDiskFile, makeStorageKey, readDiskFile, writeDiskFile } from "@/server/storage/disk";

const MIME_BY_EXT: Record<DocumentFileType, string> = {
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
  txt: "text/plain; charset=utf-8",
};

const userView = (user: { _id: string; name: string; username: string; color: string }): User => ({
  id: user._id,
  name: user.name,
  username: user.username,
  color: user.color,
});

function sanitizeFilename(raw: string): string {
  const base = path.basename(raw).replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_").trim();
  return base.slice(0, 180) || "document";
}

export function validateDocumentFile(rawName: string, bytes: Buffer): {
  filename: string;
  fileType: DocumentFileType;
  mimeType: string;
} {
  const filename = sanitizeFilename(rawName);
  const dot = filename.lastIndexOf(".");
  const ext = dot >= 0 ? filename.slice(dot).toLowerCase() : "";
  if (!DOCUMENT_FILE_EXTENSIONS.includes(ext as (typeof DOCUMENT_FILE_EXTENSIONS)[number])) {
    throw new ApiError(415, `Only PDF, CSV, and TXT files up to ${MAX_DOCUMENT_FILE_LABEL} are supported. "${filename}" is not allowed.`);
  }
  if (bytes.length === 0) {
    throw new ApiError(400, `"${filename}" is empty.`);
  }
  if (bytes.length > MAX_DOCUMENT_FILE_BYTES) {
    throw new ApiError(413, `Files can be up to ${MAX_DOCUMENT_FILE_LABEL}.`);
  }

  // Reject executable or archive signatures renamed to an allowed extension.
  const head = bytes.subarray(0, 4);
  const isExe = head[0] === 0x4d && head[1] === 0x5a;
  const isElf = head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46;
  const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
  if (isExe || isElf || isZip) {
    throw new ApiError(415, `"${filename}" does not match a valid ${ext.slice(1).toUpperCase()} file.`);
  }

  const fileType = ext.slice(1) as DocumentFileType;
  if (fileType === "txt" || fileType === "csv") {
    try {
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (decoded.includes("\0")) throw new Error("nul");
    } catch {
      throw new ApiError(415, `"${filename}" is not readable UTF-8 text.`);
    }
  }

  return { filename, fileType, mimeType: MIME_BY_EXT[fileType] };
}

export async function uploadFileDocument(
  db: Database,
  userId: string,
  input: { name: string; data: Buffer; title?: string },
) {
  await assertCan(db, userId, "documents:create");
  const { filename, fileType, mimeType } = validateDocumentFile(input.name, input.data);
  const documentId = randomUUID();
  const versionId = randomUUID();
  const storageKey = makeStorageKey(documentId, versionId, filename);
  const title = (input.title ?? filename).replaceAll("\0", "").trim().slice(0, 200) || filename;

  await writeDiskFile(db.name, storageKey, input.data);
  try {
    await db.domain.Document.create({
      _id: documentId,
      kind: "file",
      fileType,
      mimeType,
      filename,
      size: input.data.length,
      currentVersionNumber: 1,
      ownerId: userId,
      title,
      content: EMPTY_DOCUMENT,
      version: 1,
      updatedBy: userId,
      shares: [],
      groupShares: [],
      versions: [],
    });
    await db.domain.Version.create({
      _id: versionId,
      documentId,
      number: 1,
      filename,
      fileType,
      mimeType,
      size: input.data.length,
      storageKey,
      uploadedBy: userId,
    });
    return { id: documentId, versionId, number: 1, filename, fileType, mimeType, size: input.data.length };
  } catch (error) {
    await db.domain.Document.deleteOne({ _id: documentId }).catch(() => {});
    await deleteDiskFile(db.name, storageKey).catch(() => {});
    throw error;
  }
}

/** Atomically assigns sequential version numbers via unique index (documentId, number) and removes disk file on failure. */
export async function uploadFileVersion(
  db: Database,
  userId: string,
  documentId: string,
  input: { name: string; data: Buffer },
) {
  const decision = await assertCan(db, userId, "files:write", documentId, "You can view this document, but not change it.");
  const doc = await db.domain.Document.findById(documentId).lean();
  if (!doc || doc.kind !== "file") throw notFound();
  if (doc.deletedAt) {
    if (decision.accountRole !== "admin" && decision.documentRole !== "owner") throw notFound();
    throw new ApiError(409, "Restore this document from trash before uploading a new version.");
  }

  const { filename, fileType, mimeType } = validateDocumentFile(input.name, input.data);
  const versionId = randomUUID();
  const storageKey = makeStorageKey(documentId, versionId, filename);

  await writeDiskFile(db.name, storageKey, input.data);
  try {
    let createdNumber: number | null = null;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const latest = await db.domain.Version.findOne({ documentId }).sort({ number: -1 }).select({ number: 1 }).lean();
      const nextNumber = (latest?.number ?? 0) + 1;
      try {
        await db.domain.Version.create({
          _id: versionId,
          documentId,
          number: nextNumber,
          filename,
          fileType,
          mimeType,
          size: input.data.length,
          storageKey,
          uploadedBy: userId,
        });
        createdNumber = nextNumber;
        break;
      } catch (error) {
        if ((error as { code?: number }).code === 11000) continue;
        throw error;
      }
    }
    if (createdNumber === null) {
      throw new ApiError(409, "Could not assign a version number due to heavy concurrent uploads. Try again.");
    }

    await db.domain.Document.updateOne(
      { _id: documentId, $or: [{ currentVersionNumber: { $lt: createdNumber } }, { currentVersionNumber: { $exists: false } }] },
      {
        $set: {
          currentVersionNumber: createdNumber,
          filename,
          fileType,
          mimeType,
          size: input.data.length,
          updatedBy: userId,
          updatedAt: new Date(),
        },
      },
    );

    return { id: versionId, number: createdNumber, filename, fileType, mimeType, size: input.data.length };
  } catch (error) {
    await deleteDiskFile(db.name, storageKey).catch(() => {});
    throw error;
  }
}

export async function listFileVersions(db: Database, userId: string, documentId: string): Promise<FileVersionSummary[]> {
  const decision = await assertCan(db, userId, "files:read", documentId);
  const doc = await db.domain.Document.findById(documentId).lean();
  if (!doc || doc.kind !== "file") throw notFound();
  if (doc.deletedAt && decision.accountRole !== "admin" && decision.documentRole !== "owner") {
    throw notFound();
  }
  const rows = await db.domain.Version.find({ documentId }).sort({ number: -1 }).lean();
  const users = await db.domain.User.find({ _id: { $in: rows.map((r) => r.uploadedBy) } }).lean();
  const userMap = new Map(users.map((u) => [u._id, userView(u)]));
  return rows.map((row) => ({
    id: row._id,
    number: row.number,
    filename: row.filename,
    fileType: row.fileType,
    mimeType: row.mimeType,
    size: row.size,
    uploadedBy: userMap.get(row.uploadedBy) ?? { id: row.uploadedBy, name: "Unknown", username: "unknown", color: "#555" },
    createdAt: new Date(row.createdAt).toISOString(),
  }));
}

export async function readFileVersionBytes(
  db: Database,
  userId: string,
  documentId: string,
  versionId?: string,
) {
  const decision = await assertCan(db, userId, "files:read", documentId);
  const doc = await db.domain.Document.findById(documentId).lean();
  if (!doc || doc.kind !== "file") throw notFound();
  if (doc.deletedAt && decision.accountRole !== "admin" && decision.documentRole !== "owner") {
    throw notFound();
  }
  const version = versionId
    ? await db.domain.Version.findOne({ _id: versionId, documentId }).lean()
    : await db.domain.Version.findOne({ documentId }).sort({ number: -1 }).lean();
  if (!version) throw notFound();
  const data = await readDiskFile(db.name, version.storageKey);
  return {
    id: version._id,
    number: version.number,
    filename: version.filename,
    fileType: version.fileType,
    mimeType: version.mimeType,
    size: version.size,
    data,
  };
}
