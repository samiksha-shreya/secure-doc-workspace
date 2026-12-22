import { z } from "zod";
import { createAccount, listAccounts } from "@/server/auth/accounts";
import { ApiError } from "@/server/http/errors";
import { publicRoute, route } from "@/server/http/route";
import { startSession } from "@/server/auth/session";

const registration = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80, "Names can be up to 80 characters."),
  username: z.string().trim().toLowerCase().regex(
    /^[a-z0-9._-]{3,30}$/, "Usernames are 3 to 30 characters: letters, numbers, dots, dashes and underscores.",
  ),
  password: z.string().min(8, "Use at least 8 characters for your password.").max(200, "That password is too long."),
});

export const GET = route(({ db, user }) => listAccounts(db, user.id), "accounts:list");

/** Creates an account and signs the person in. */
export const POST = publicRoute(async ({ request, db }) => {
  const input = registration.safeParse(await request.json());
  if (!input.success) throw new ApiError(400, input.error.issues[0].message);
  const user = await createAccount(db, input.data);
  await startSession(user.id);
  return { ok: true };
}, "auth:signup");
