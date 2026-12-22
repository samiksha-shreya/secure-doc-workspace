import { disposition } from "@/server/http/download";
import { readFile, removeAttachment } from "@/server/documents/files";
import { route } from "@/server/http/route";

type Params = { id: string; fileId: string };

export const GET = route<Params>(async ({ db, user, params }) => {
  const file = await readFile(db, user.id, params.id, params.fileId);
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.type,
      // Attachments always download, so an uploaded web page can never run on this site.
      "Content-Disposition": disposition(file.kind === "image" ? "inline" : "attachment", file.name),
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}, "files:read", (p) => p.id);

export const DELETE = route<Params>(
  ({ db, user, params }) => removeAttachment(db, user.id, params.id, params.fileId),
  "files:write",
  (p) => p.id,
);
