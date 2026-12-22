import { NextResponse } from "next/server";
import { z } from "zod";
import { createAccount, listAccounts } from "@/server/auth/accounts";
import { getDatabase } from "@/server/db/client";
import { ApiError } from "@/server/http/errors";
import { errorResponse } from "@/server/http/route";
import { currentUser, startSession } from "@/server/auth/session";

const registration = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80, "Names can be up to 80 characters."),
  username: z.string().trim().toLowerCase().regex(
    /^[a-z0-9._-]{3,30}$/, "Usernames are 3 to 30 characters: letters, numbers, dots, dashes and underscores.",
  ),
  password: z.string().min(8, "Use at least 8 characters for your password.").max(200, "That password is too long."),
});

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) throw new ApiError(401, "Sign in to continue.");
    return NextResponse.json(await listAccounts(await getDatabase(), user.id));
  } catch (error) { return errorResponse(error); }
}

/** Creates an account and signs the person in. */
export async function POST(request: Request) {
  try {
    const input = registration.safeParse(await request.json());
    if (!input.success) throw new ApiError(400, input.error.issues[0].message);
    const user = await createAccount(await getDatabase(), input.data);
    await startSession(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
