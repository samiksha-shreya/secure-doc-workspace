import { listDocuments } from "@/server/documents/documents";
import { uploadFileDocument } from "@/server/documents/file-documents";
import { readUpload, route } from "@/server/http/route";
import { MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL } from "@/lib/upload-limits";

export const GET = route(({ db, user, request }) => {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? undefined;
  const typeParam = url.searchParams.get("type") ?? "all";
  const scopeParam = url.searchParams.get("scope") ?? "all";
  const type = (["all", "pdf", "csv", "txt", "rich"].includes(typeParam) ? typeParam : "all") as "all" | "pdf" | "csv" | "txt" | "rich";
  const scope = (["all", "owned", "shared", "trash"].includes(scopeParam) ? scopeParam : "all") as "all" | "owned" | "shared" | "trash";
  return listDocuments(db, user.id, { q, type, scope });
}, "documents:list");

export const POST = route(async ({ db, user, request }) => {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const { file, form } = await readUpload(request, MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL);
    const title = form.get("title");
    return uploadFileDocument(db, user.id, {
      name: file.name,
      data: Buffer.from(await file.arrayBuffer()),
      title: typeof title === "string" ? title : undefined,
    });
  }
  const { createDocument } = await import("@/server/documents/documents");
  return createDocument(db, user.id);
}, "documents:create");
