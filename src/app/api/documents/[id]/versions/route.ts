import { z } from "zod";
import { keepDraft, listVersions } from "@/server/documents/documents";
import { route } from "@/server/http/route";

type Params = { id: string };

const draft = z.object({ content: z.unknown() });

export const GET = route<Params>(({ db, user, params }) => listVersions(db, user.id, params.id), "versions:read", (p) => p.id);

export const POST = route<Params>(
  async ({ db, user, params, request }) => keepDraft(db, user.id, params.id, draft.parse(await request.json()).content),
  "versions:write",
  (p) => p.id,
);
