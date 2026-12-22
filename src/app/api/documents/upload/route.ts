import { uploadFileDocument } from "@/server/documents/file-documents";
import { readUpload, route } from "@/server/http/route";
import { MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL } from "@/lib/upload-limits";

export const POST = route(async ({ db, user, request }) => {
  const { file, form } = await readUpload(request, MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL);
  const title = form.get("title");
  return uploadFileDocument(db, user.id, {
    name: file.name,
    data: Buffer.from(await file.arrayBuffer()),
    title: typeof title === "string" ? title : undefined,
  });
}, "documents:create");
