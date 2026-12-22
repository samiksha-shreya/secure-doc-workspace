import { z } from "zod";
import { createShareLink, listShareLinks } from "@/server/documents/share-links";
import { route } from "@/server/http/route";

type Params = { id: string };
const bodySchema = z.object({ durationMinutes: z.number().positive().max(60 * 24 * 30) });

export const GET = route<Params>(
  ({ db, user, params }) => listShareLinks(db, user.id, params.id),
  "documents:links",
  (p) => p.id,
);

export const POST = route<Params>(async ({ db, user, params, request }) => {
  const { durationMinutes } = bodySchema.parse(await request.json());
  return createShareLink(db, user.id, params.id, durationMinutes);
}, "documents:links", (p) => p.id);
