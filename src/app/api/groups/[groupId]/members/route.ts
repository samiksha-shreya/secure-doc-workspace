import { z } from "zod";
import { addGroupMember, removeGroupMember } from "@/server/auth/groups";
import { route } from "@/server/http/route";

type Params = { groupId: string };
const addSchema = z.object({ user: z.string().min(1).max(100) });
const removeSchema = z.object({ userId: z.string().min(1).max(100) });

export const POST = route<Params>(async ({ db, user, params, request }) => {
  const { user: target } = addSchema.parse(await request.json());
  return addGroupMember(db, user.id, params.groupId, target);
}, "groups:manage");

export const DELETE = route<Params>(async ({ db, user, params, request }) => {
  const { userId } = removeSchema.parse(await request.json());
  return removeGroupMember(db, user.id, params.groupId, userId);
}, "groups:manage");
