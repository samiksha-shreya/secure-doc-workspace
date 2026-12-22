import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import type { Account } from "@/lib/types";
import { getDatabase, type Database } from "@/server/db/client";
import { ApiError, notFound } from "./errors";
import { currentUser } from "@/server/auth/session";
import { assertCan, can, type Action } from "@/server/auth/policy";

interface Context<P> {
  request: Request;
  params: P;
  user: Account;
  db: Database;
}

const resourceId = z.string().min(1).max(128).regex(/^[a-z0-9_-]+$/i);

/** Wraps an authenticated handler with ID validation, live DB policy check, and consistent error formatting. */
export function route<P extends Record<string, string> = Record<string, never>>(
  handler: (context: Context<P>) => Promise<unknown>,
  action: Action = "session:active",
  getDocId?: (params: P) => string | undefined,
) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      const params = ((await context?.params) ?? {}) as P;
      // Keep malformed identifiers indistinguishable from missing resources.
      if (Object.values(params).some((value) => !resourceId.safeParse(value).success)) throw notFound();
      const user = await currentUser();
      if (!user) throw new ApiError(401, "Sign in to continue.");
      const db = await getDatabase();
      const docId = getDocId ? getDocId(params) : undefined;
      await assertCan(db, user.id, action, docId);
      const pageUser = request.headers.get("x-workspace-user");
      if (pageUser && pageUser !== user.id) {
        throw new ApiError(401, "You signed in with a different account in another tab. Reload this page to continue.");
      }
      const result = await handler({ request, params, user, db });
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Wraps unauthenticated routes through the same policy layer so no route bypasses can(). */
export function publicRoute<P extends Record<string, string> = Record<string, never>>(
  handler: (context: { request: Request; params: P; db: Database }) => Promise<unknown>,
  action: Action,
) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      const params = ((await context?.params) ?? {}) as P;
      if (Object.values(params).some((value) => !resourceId.safeParse(value).success)) throw notFound();
      const db = await getDatabase();
      const decision = await can(db, null, action);
      if (!decision.allowed) throw new ApiError(403, "This action is unavailable.");
      const result = await handler({ request, params, db });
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
