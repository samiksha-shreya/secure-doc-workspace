import { documentToMarkdown } from "@/server/conversion/convert";
import { disposition } from "@/server/http/download";
import { getDocument } from "@/server/documents/documents";
import { route } from "@/server/http/route";

export const GET = route<{ id: string }>(async ({ db, user, params, request }) => {
  const { title, content } = await getDocument(db, user.id, params.id);
  return new Response(documentToMarkdown(title, content, new URL(request.url).origin), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": disposition("attachment", `${title}.md`),
    },
  });
}, "documents:read", (p) => p.id);
