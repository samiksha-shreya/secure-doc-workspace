import { z } from "zod";
import { importFile } from "@/server/conversion/convert";
import { convertForDocument, createFromImport } from "@/server/documents/files";
import { readUpload, route } from "@/server/http/route";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/lib/upload-limits";

/**
 * Turns a file into a new document, or, when `documentId` is sent, into content
 * for the open editor to insert.
 */
export const POST = route(async ({ db, user, request }) => {
  const { file, form } = await readUpload(request, MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL);
  const imported = await importFile(file.name, Buffer.from(await file.arrayBuffer()));
  const { warnings } = imported;
  const documentId = form.get("documentId");
  if (documentId === null) return { ...(await createFromImport(db, user.id, imported)), warnings };
  return { content: await convertForDocument(db, user.id, z.uuid().parse(documentId), imported), warnings };
}, "documents:create");
