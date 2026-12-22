import { listFileVersions, uploadFileVersion } from "@/server/documents/file-documents";
import { readUpload, route } from "@/server/http/route";
import { MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL } from "@/lib/upload-limits";

type Params = { id: string };

export const GET = route<Params>(
  ({ db, user, params }) => listFileVersions(db, user.id, params.id),
  "files:read",
  (p) => p.id,
);

export const POST = route<Params>(async ({ db, user, params, request }) => {
  const { file } = await readUpload(request, MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL);
  return uploadFileVersion(db, user.id, params.id, {
    name: file.name,
    data: Buffer.from(await file.arrayBuffer()),
  });
}, "files:write", (p) => p.id);
