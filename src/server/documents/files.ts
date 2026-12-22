import { randomUUID } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import type { Attachment } from "@/lib/types";
import { MAX_FILE_BYTES, MAX_FILE_LABEL } from "@/lib/upload-limits";
import type { ImportedFile } from "@/server/conversion/convert";
import type { Database, Queryable } from "@/server/db/client";
import { createDocument, requireRole } from "./documents";
import { ApiError } from "@/server/http/errors";
import { imageType } from "@/server/conversion/image-type";

const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

export const fileUrl = (documentId: string, fileId: string) => `/api/documents/${documentId}/files/${fileId}`;

export interface NewFile {
  name: string;
  data: Buffer;
  /** Images appear inside the text. Attachments are listed under it. */
  kind: "image" | "attachment";
}

/** Files live in Postgres, so they share the document's access rules, deletion and backups. */
export async function addFile(
  db: Queryable, userId: string, documentId: string, file: NewFile, id: string = randomUUID(),
): Promise<Attachment> {
  await requireRole(db, documentId, userId, ["owner", "editor"]);
  if (file.data.length === 0) throw new ApiError(400, `"${file.name}" is empty.`);
  if (file.data.length > MAX_FILE_BYTES) throw new ApiError(413, `Files can be up to ${MAX_FILE_LABEL}.`);
  const type = imageType(file.data);
  if (file.kind === "image" && !type) throw new ApiError(415, "Use a PNG, JPEG, GIF or WebP image.");

  const [{ used }] = await db.query<{ used: number }>(
    "SELECT coalesce(sum(size), 0)::int AS used FROM document_files WHERE document_id = $1",
    [documentId],
  );
  if (used + file.data.length > MAX_DOCUMENT_BYTES) {
    throw new ApiError(413, "This document has reached its 50 MB limit for images and attachments.");
  }
  const name = file.name.replace(/[\u0000-\u001f]/g, "").slice(-200) || "file";
  await db.query(
    `INSERT INTO document_files (id, document_id, kind, name, type, size, data, added_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, documentId, file.kind, name, type ?? "application/octet-stream", file.data.length, file.data, userId],
  );
  return { id, name, size: file.data.length, url: fileUrl(documentId, id) };
}

export async function listAttachments(db: Queryable, userId: string, documentId: string): Promise<Attachment[]> {
  await requireRole(db, documentId, userId, ["owner", "editor", "viewer"]);
  const rows = await db.query<{ id: string; name: string; size: number }>(
    `SELECT id, name, size FROM document_files WHERE document_id = $1 AND kind = 'attachment' ORDER BY added_at`,
    [documentId],
  );
  return rows.map((row) => ({ ...row, url: fileUrl(documentId, row.id) }));
}

export async function readFile(
  db: Queryable, userId: string, documentId: string, fileId: string,
): Promise<{ kind: NewFile["kind"]; name: string; type: string; data: Uint8Array }> {
  await requireRole(db, documentId, userId, ["owner", "editor", "viewer"]);
  const [file] = await db.query<{ kind: NewFile["kind"]; name: string; type: string; data: Uint8Array }>(
    "SELECT kind, name, type, data FROM document_files WHERE id = $1 AND document_id = $2",
    [fileId, documentId],
  );
  if (!file) throw new ApiError(404, "That file no longer exists.");
  return file;
}

/** Only attachments: an image may still be needed by an earlier version of the text. */
export async function removeAttachment(
  db: Queryable, userId: string, documentId: string, fileId: string,
): Promise<void> {
  await requireRole(db, documentId, userId, ["owner", "editor"]);
  await db.query("DELETE FROM document_files WHERE id = $1 AND document_id = $2 AND kind = 'attachment'", [
    fileId, documentId,
  ]);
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
  const save = async (tx: Queryable, userId: string) => {
    for (const { id, name, data } of images) await addFile(tx, userId, documentId, { name, data, kind: "image" }, id);
  };
  return { content: visit(imported.content), save };
}

export async function createFromImport(db: Database, userId: string, imported: ImportedFile): Promise<{ id: string }> {
  const id = randomUUID();
  const { content, save } = placeImages(imported, id);
  return db.transaction(async (tx) => {
    await createDocument(tx, userId, { id, title: imported.title, content });
    await save(tx, userId);
    return { id };
  });
}

/** Returns content ready to insert into an existing document. */
export async function convertForDocument(
  db: Database, userId: string, documentId: string, imported: ImportedFile,
): Promise<JSONContent> {
  const { content, save } = placeImages(imported, documentId);
  await db.transaction(async (tx) => {
    await requireRole(tx, documentId, userId, ["owner", "editor"]);
    await save(tx, userId);
  });
  return content;
}
