import { resolvePublicShareLink } from "@/server/documents/share-links";
import { publicRoute } from "@/server/http/route";

export const GET = publicRoute<{ token: string }>(
  ({ db, params }) => resolvePublicShareLink(db, params.token),
  "share-link:read",
);
