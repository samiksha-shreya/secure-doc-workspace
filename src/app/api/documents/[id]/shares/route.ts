import { z } from "zod";
import { listCollaborators, removeCollaborator, shareDocument } from "@/server/documents/documents";
import { route } from "@/server/http/route";

type Params = { id: string };

const grant = z.object({ username: z.string().min(1).max(100), role: z.enum(["viewer", "editor"]) });
const revoke = z.object({ userId: z.string() });

export const GET = route<Params>(({ db, user, params }) => listCollaborators(db, user.id, params.id), "documents:read", (p) => p.id);

export const POST = route<Params>(async ({ db, user, params, request }) => {
  const { username, role } = grant.parse(await request.json());
  await shareDocument(db, user.id, params.id, username, role);
  return listCollaborators(db, user.id, params.id);
}, "documents:share", (p) => p.id);

export const DELETE = route<Params>(
  async ({ db, user, params, request }) => removeCollaborator(db, user.id, params.id, revoke.parse(await request.json()).userId),
  "documents:read",
  (p) => p.id,
);
