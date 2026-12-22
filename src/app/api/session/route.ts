import { NextResponse } from "next/server";
import { z } from "zod";
import { signIn } from "@/server/auth/accounts";
import { getDatabase } from "@/server/db/client";
import { errorResponse } from "@/server/http/route";
import { endSession, startSession } from "@/server/auth/session";

const credentials = z.object({ username: z.string().trim().max(100), password: z.string().max(200) });

export async function POST(request: Request) {
  try {
    const { username, password } = credentials.parse(await request.json());
    const user = await signIn(await getDatabase(), username, password);
    await startSession(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE() {
  await endSession();
  return NextResponse.json({ ok: true });
}
