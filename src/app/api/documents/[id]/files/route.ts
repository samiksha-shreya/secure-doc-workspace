import { addFile } from "@/server/documents/files";
import { readUpload, route } from "@/server/http/route";
import { MAX_FILE_BYTES, MAX_FILE_LABEL } from "@/lib/upload-limits";

export const POST = route<{ id: string }>(async ({ db, user, params, request }) => {
  const { file, form } = await readUpload(request, MAX_FILE_BYTES, MAX_FILE_LABEL);
  return addFile(db, user.id, params.id, {
    name: file.name,
    data: Buffer.from(await file.arrayBuffer()),
    kind: form.get("kind") === "image" ? "image" : "attachment",
  });
}, "files:write", (p) => p.id);
