import { purgeDocument } from "@/server/documents/documents";
import { route } from "@/server/http/route";

export const DELETE = route<{ id: string }>(
  ({ db, user, params }) => purgeDocument(db, user.id, params.id),
  "documents:purge",
  (p) => p.id,
);
