import { NextResponse } from "next/server";
import { z } from "zod";
import { changeAccountRole } from "@/server/auth/accounts";
import { currentUser } from "@/server/auth/session";
import { getDatabase } from "@/server/db/client";
import { ApiError } from "@/server/http/errors";
import { errorResponse } from "@/server/http/route";

const input = z.object({ accountRole: z.enum(["admin", "editor", "viewer"]) });
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser();
    if (!user) throw new ApiError(401, "Sign in to continue.");
    const { id } = await context.params;
    const { accountRole } = input.parse(await request.json());
    return NextResponse.json(await changeAccountRole(await getDatabase(), user.id, id, accountRole));
  } catch (error) { return errorResponse(error); }
}
