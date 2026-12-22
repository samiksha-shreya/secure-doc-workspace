import { disposition } from "@/server/http/download";
import { readFileVersionBytes } from "@/server/documents/file-documents";
import { route } from "@/server/http/route";

type Params = { id: string; versionId: string };

export const GET = route<Params>(async ({ db, user, params }) => {
  const file = await readFileVersionBytes(db, user.id, params.id, params.versionId);
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": disposition("attachment", `v${file.number}-${file.filename}`),
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}, "files:read", (p) => p.id);
