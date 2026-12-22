import { NextResponse } from "next/server";
import { startSession } from "@/server/auth/session";
import { getDatabase } from "@/server/db/client";
import { createDemo } from "@/server/demo/workspace";
import { errorResponse } from "@/server/http/route";

/** Creates a demo workspace and signs the visitor in to it. */
export async function POST() {
  try {
    const { userId, documentIds } = await createDemo(await getDatabase());
    await startSession(userId);
    return NextResponse.json({ documentIds });
  } catch (error) {
    return errorResponse(error);
  }
}
