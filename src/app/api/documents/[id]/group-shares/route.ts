import { z } from "zod";
import { listGroupShares, removeGroupShare, shareDocumentWithGroup } from "@/server/documents/documents";
import { route } from "@/server/http/route";

type Params = { id: string };
const grantSchema = z.object({ groupId: z.string().min(1), role: z.enum(["viewer", "editor"]) });
const revokeSchema = z.object({ groupId: z.string().min(1) });

export const GET = route<Params>(
  ({ db, user, params }) => listGroupShares(db, user.id, params.id),
  "documents:read",
  (p) => p.id,
);

export const POST = route<Params>(async ({ db, user, params, request }) => {
  const { groupId, role } = grantSchema.parse(await request.json());
  return shareDocumentWithGroup(db, user.id, params.id, groupId, role);
}, "documents:share", (p) => p.id);

export const DELETE = route<Params>(async ({ db, user, params, request }) => {
  const { groupId } = revokeSchema.parse(await request.json());
  return removeGroupShare(db, user.id, params.id, groupId);
}, "documents:share", (p) => p.id);
