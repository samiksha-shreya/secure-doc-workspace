import { disposition } from "@/server/http/download";
import { readPublicShareFile } from "@/server/documents/share-links";
import { publicRoute } from "@/server/http/route";

export const GET = publicRoute<{ token: string }>(async ({ db, params }) => {
  const file = await readPublicShareFile(db, params.token);
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": disposition("inline", file.filename),
      // Same as the signed-in preview: a sandboxed document stops Chrome rendering the PDF.
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}, "share-link:read");
