import { z } from "zod";
import { createGroup, listGroups } from "@/server/auth/groups";
import { route } from "@/server/http/route";

const createSchema = z.object({
  name: z.string().trim().min(1).max(80),
  memberIds: z.array(z.string()).optional(),
});

export const GET = route(({ db, user }) => listGroups(db, user.id), "groups:list");

export const POST = route(async ({ db, user, request }) => {
  const { name, memberIds } = createSchema.parse(await request.json());
  return createGroup(db, user.id, name, memberIds);
}, "groups:manage");
