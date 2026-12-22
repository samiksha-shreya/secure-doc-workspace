import { z } from "zod";
import { addComment, listComments } from "@/server/documents/comments";
import { route } from "@/server/http/route";

const noNul = (text: string) => !text.includes("\u0000");
const comment = z.object({
  id: z.uuid(),
  parentId: z.uuid().optional(),
  quote: z.string().max(300).refine(noNul).optional(),
  body: z.string().max(5000).refine(noNul),
});

// Every change returns the whole list, so the page never has to merge it.
export const POST = route<{ id: string }>(async ({ db, user, params, request }) => {
  await addComment(db, user.id, params.id, comment.parse(await request.json()));
  return listComments(db, user.id, params.id);
}, "comments:write", (p) => p.id);
