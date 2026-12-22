import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import type { User } from "@/lib/types";
import { getDatabase, type Database } from "@/server/db/client";
import { ApiError, notFound } from "./errors";
import { currentUser } from "@/server/auth/session";

interface Context<P> {
  request: Request;
  params: P;
  user: User;
  db: Database;
}

const uuid = z.uuid();

/** Wraps a handler with sign-in, ID checks and one consistent error shape: `{ error, ... }`. */
export function route<P extends Record<string, string> = Record<string, never>>(
  handler: (context: Context<P>) => Promise<unknown>,
) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      const params = ((await context?.params) ?? {}) as P;
      // Keep malformed identifiers indistinguishable from missing resources.
      if (Object.values(params).some((value) => !uuid.safeParse(value).success)) throw notFound();
      const user = await currentUser();
      if (!user) throw new ApiError(401, "Sign in to continue.");
      const pageUser = request.headers.get("x-workspace-user");
      if (pageUser && pageUser !== user.id) {
        throw new ApiError(401, "You signed in with a different account in another tab. Reload this page to continue.");
      }
      const result = await handler({ request, params, user, db: await getDatabase() });
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message, ...error.details }, { status: error.status });
  }
  if (error instanceof ZodError || error instanceof SyntaxError) {
    return NextResponse.json({ error: "That request wasn't valid." }, { status: 400 });
  }
  // Text or numbers the backing store cannot represent, such as NUL characters.
  if (["22021", "22P02", "22P05", "22003"].includes((error as { code?: string })?.code ?? "")) {
    return NextResponse.json({ error: "That contains characters we can't save." }, { status: 400 });
  }
  console.error(error);
  return NextResponse.json({ error: "Something went wrong on our side. Try again." }, { status: 500 });
}

const FORM_OVERHEAD_BYTES = 10_000;

/** Reads an uploaded file, refusing oversized requests before buffering them. */
export async function readUpload(request: Request, maxBytes: number, maxLabel: string) {
  if (Number(request.headers.get("content-length")) > maxBytes + FORM_OVERHEAD_BYTES) {
    throw new ApiError(413, `Files can be up to ${maxLabel}.`);
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof File)) throw new ApiError(400, "Choose a file to upload.");
  return { form, file };
}
