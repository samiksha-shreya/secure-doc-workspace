import { randomUUID } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import type { Attachment } from "@/lib/types";
import { MAX_FILE_BYTES, MAX_FILE_LABEL } from "@/lib/upload-limits";
import type { ImportedFile } from "@/server/conversion/convert";
import type { Database } from "@/server/db/client";
import { assertCan } from "@/server/auth/policy";
import { createDocument } from "./documents";
import { ApiError, notFound } from "@/server/http/errors";
import { imageType } from "@/server/conversion/image-type";

const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

export const fileUrl = (documentId: string, fileId: string) => `/api/documents/${documentId}/files/${fileId}`;

export interface NewFile {
  name: string;
  data: Buffer;
  /** Images appear inside the text. Attachments are listed under it. */
  kind: "image" | "attachment";
}

/** File bytes stay behind the same document access checks as their metadata. */
export async function addFile(
  db: Database, userId: string, documentId: string, file: NewFile, id: string = randomUUID(),
): Promise<Attachment> {
  await assertCan(db, userId, "files:write", documentId, "You can view this document, but not change it.");
  if (file.data.length === 0) throw new ApiError(400, `"${file.name}" is empty.`);
  if (file.data.length > MAX_FILE_BYTES) throw new ApiError(413, `Files can be up to ${MAX_FILE_LABEL}.`);
  const type = imageType(file.data);
  if (file.kind === "image" && !type) throw new ApiError(415, "Use a PNG, JPEG, GIF or WebP image.");

  const [usage] = await db.domain.File.aggregate<{ used: number }>([{ $match: { documentId } }, { $group: { _id: null, used: { $sum: "$size" } } }]);
  const used = usage?.used ?? 0;
  if (used + file.data.length > MAX_DOCUMENT_BYTES) {
    throw new ApiError(413, "This document has reached its 50 MB limit for images and attachments.");
  }
  const name = file.name.replace(/[\u0000-\u001f]/g, "").slice(-200) || "file";
  await db.domain.File.create({ _id: id, documentId, kind: file.kind, name, type: type ?? "application/octet-stream", size: file.data.length, data: file.data, addedBy: userId });
  return { id, name, size: file.data.length, url: fileUrl(documentId, id) };
}

export async function listAttachments(db: Database, userId: string, documentId: string): Promise<Attachment[]> {
  const decision = await assertCan(db, userId, "files:read", documentId);
  const doc = await db.domain.Document.findById(documentId).lean();
  if (!doc) throw notFound();
  if (doc.deletedAt && decision.accountRole !== "admin" && decision.documentRole !== "owner") throw notFound();
  const rows = await db.domain.File.find({ documentId, kind: "attachment" }).sort({ addedAt: 1 }).lean();
  return rows.map((row) => ({ id: row._id, name: row.name, size: row.size, url: fileUrl(documentId, row._id) }));
}

export async function readFile(
  db: Database, userId: string, documentId: string, fileId: string,
): Promise<{ kind: NewFile["kind"]; name: string; type: string; data: Uint8Array }> {
  const decision = await assertCan(db, userId, "files:read", documentId);
  const doc = await db.domain.Document.findById(documentId).lean();
  if (!doc) throw notFound();
  if (doc.deletedAt && decision.accountRole !== "admin" && decision.documentRole !== "owner") throw notFound();
  const file = await db.domain.File.findOne({ _id: fileId, documentId });
  if (!file) throw new ApiError(404, "That file no longer exists.");
  return file;
}

/** Only attachments: an image may still be needed by an earlier version of the text. */
export async function removeAttachment(
  db: Database, userId: string, documentId: string, fileId: string,
): Promise<void> {
  await assertCan(db, userId, "files:write", documentId, "You can view this document, but not change it.");
  await db.domain.File.deleteOne({ _id: fileId, documentId, kind: "attachment" });
}

// --- Importing files that contain images --------------------------------------

/** Gives each extracted image an ID and points the text's placeholders at it. */
function placeImages(imported: ImportedFile, documentId: string) {
  const images = imported.images.map((image) => ({ ...image, id: randomUUID() }));
  const visit = (node: JSONContent): JSONContent => {
    const index = node.type === "image" ? /^import:(\d+)$/.exec(node.attrs?.src)?.[1] : undefined;
    return {
      ...node,
      ...(index && { attrs: { ...node.attrs, src: fileUrl(documentId, images[Number(index)].id) } }),
      ...(node.content && { content: node.content.map(visit) }),
    };
  };
  const save = async (tx: Database, userId: string) => {
    for (const { id, name, data } of images) await addFile(tx, userId, documentId, { name, data, kind: "image" }, id);
  };
  return { content: visit(imported.content), save };
}

export async function createFromImport(db: Database, userId: string, imported: ImportedFile): Promise<{ id: string }> {
  const id = randomUUID();
  const { content, save } = placeImages(imported, id);
  await createDocument(db, userId, { id, title: imported.title, content });
  await save(db, userId);
  return { id };
}

/** Returns content ready to insert into an existing document. */
export async function convertForDocument(
  db: Database, userId: string, documentId: string, imported: ImportedFile,
): Promise<JSONContent> {
  const { content, save } = placeImages(imported, documentId);
  await assertCan(db, userId, "files:write", documentId, "You can view this document, but not change it.");
  await save(db, userId);
  return content;
}
