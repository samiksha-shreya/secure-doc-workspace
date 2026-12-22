import { deleteGroup } from "@/server/auth/groups";
import { route } from "@/server/http/route";

export const DELETE = route<{ groupId: string }>(
  ({ db, user, params }) => deleteGroup(db, user.id, params.groupId),
  "groups:manage",
);
