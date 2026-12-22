import { z } from "zod";
import { signIn } from "@/server/auth/accounts";
import { endSession, startSession } from "@/server/auth/session";
import { publicRoute } from "@/server/http/route";

const credentials = z.object({ username: z.string().trim().max(100), password: z.string().max(200) });

export const POST = publicRoute(async ({ request, db }) => {
  const { username, password } = credentials.parse(await request.json());
  const user = await signIn(db, username, password);
  await startSession(user.id);
  return { ok: true };
}, "auth:login");

export const DELETE = publicRoute(async () => {
  await endSession();
  return { ok: true };
}, "session:end");
