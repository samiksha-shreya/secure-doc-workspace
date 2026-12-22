import { startSession } from "@/server/auth/session";
import { createDemo } from "@/server/demo/workspace";
import { publicRoute } from "@/server/http/route";

/** Creates a demo workspace and signs the visitor in to it. */
export const POST = publicRoute(async ({ db }) => {
  const { userId, documentIds } = await createDemo(db);
  await startSession(userId);
  return { documentIds };
}, "demo:create");
