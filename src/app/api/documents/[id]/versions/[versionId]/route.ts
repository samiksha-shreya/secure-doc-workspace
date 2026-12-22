import { getVersion, restoreVersion } from "@/server/documents/documents";
import { route } from "@/server/http/route";

type Params = { id: string; versionId: string };

export const GET = route<Params>(({ db, user, params }) => getVersion(db, user.id, params.id, params.versionId), "versions:read", (p) => p.id);

/** POST restores this version. */
export const POST = route<Params>(
  ({ db, user, params }) => restoreVersion(db, user.id, params.id, params.versionId),
  "versions:write",
  (p) => p.id,
);
