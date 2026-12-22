import { z } from "zod";
import { listComments } from "@/server/documents/comments";
import { syncDocument } from "@/server/documents/documents";
import { listAttachments } from "@/server/documents/files";
import { route } from "@/server/http/route";

const body = z.object({ version: z.number().int().nonnegative() });

export const POST = route<{ id: string }>(async ({ db, user, params, request }) => ({
  ...(await syncDocument(db, user.id, params.id, body.parse(await request.json()).version)),
  attachments: await listAttachments(db, user.id, params.id),
  comments: await listComments(db, user.id, params.id),
}), "documents:read", (p) => p.id);
