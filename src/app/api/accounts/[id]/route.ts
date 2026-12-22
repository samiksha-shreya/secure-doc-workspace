import { z } from "zod";
import { changeAccountRole } from "@/server/auth/accounts";
import { route } from "@/server/http/route";

const input = z.object({ accountRole: z.enum(["admin", "editor", "viewer"]) });

export const PATCH = route<{ id: string }>(async ({ db, user, params, request }) => {
  const { accountRole } = input.parse(await request.json());
  return changeAccountRole(db, user.id, params.id, accountRole);
}, "accounts:change-role");
