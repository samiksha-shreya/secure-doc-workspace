import { restoreDocument } from "@/server/documents/documents";
import { route } from "@/server/http/route";

export const POST = route<{ id: string }>(
  ({ db, user, params }) => restoreDocument(db, user.id, params.id),
  "documents:restore",
  (p) => p.id,
);
