import { z } from "zod";
import { deleteComment, listComments, resolveThread } from "@/server/documents/comments";
import { route } from "@/server/http/route";

type Params = { id: string; commentId: string };

const change = z.object({ resolved: z.boolean() });

export const PATCH = route<Params>(async ({ db, user, params, request }) => {
  await resolveThread(db, user.id, params.id, params.commentId, change.parse(await request.json()).resolved);
  return listComments(db, user.id, params.id);
}, "comments:write", (p) => p.id);

export const DELETE = route<Params>(async ({ db, user, params }) => {
  await deleteComment(db, user.id, params.id, params.commentId);
  return listComments(db, user.id, params.id);
}, "comments:write", (p) => p.id);
