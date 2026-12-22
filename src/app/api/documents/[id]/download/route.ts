import { disposition } from "@/server/http/download";
import { readFileVersionBytes } from "@/server/documents/file-documents";
import { route } from "@/server/http/route";

type Params = { id: string };

export const GET = route<Params>(async ({ db, user, params, request }) => {
  const url = new URL(request.url);
  const inline = url.searchParams.get("inline") === "1";
  const file = await readFileVersionBytes(db, user.id, params.id);
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": disposition(inline ? "inline" : "attachment", file.filename),
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}, "files:read", (p) => p.id);
