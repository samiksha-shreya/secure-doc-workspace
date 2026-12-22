import { revokeShareLink } from "@/server/documents/share-links";
import { route } from "@/server/http/route";

type Params = { id: string; linkId: string };

export const DELETE = route<Params>(
  ({ db, user, params }) => revokeShareLink(db, user.id, params.id, params.linkId),
  "documents:links",
  (p) => p.id,
);
