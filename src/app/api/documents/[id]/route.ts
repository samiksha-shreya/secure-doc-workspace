import { z } from "zod";
import { deleteDocument, getDocument, renameDocument, saveContent } from "@/server/documents/documents";
import { route } from "@/server/http/route";

type Params = { id: string };

const patch = z.union([
  z.strictObject({ title: z.string() }),
  z.strictObject({
    content: z.unknown(),
    baseVersion: z.number().int().positive(),
    overwrite: z.boolean().optional(),
  }),
]);

export const GET = route<Params>(({ db, user, params }) => getDocument(db, user.id, params.id), "documents:read", (p) => p.id);

export const PATCH = route<Params>(async ({ db, user, params, request }) => {
  const input = patch.parse(await request.json());
  return "title" in input
    ? renameDocument(db, user.id, params.id, input.title)
    : saveContent(db, user.id, params.id, input);
}, "documents:edit", (p) => p.id);

export const DELETE = route<Params>(({ db, user, params }) => deleteDocument(db, user.id, params.id), "documents:delete", (p) => p.id);
