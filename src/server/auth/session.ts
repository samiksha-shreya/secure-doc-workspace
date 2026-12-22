import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import type { Account } from "@/lib/types";
import { getDatabase } from "@/server/db/client";

const COOKIE = "sdw_session";
const WEEK_SECONDS = 60 * 60 * 24 * 7;

function secret(): Uint8Array {
  const value = process.env.SESSION_SECRET;
  const isDeployed = Boolean(process.env.VERCEL || process.env.RAILWAY_ENVIRONMENT);
  if (!value && isDeployed) throw new Error("SESSION_SECRET must be set in production.");
  return new TextEncoder().encode(value ?? "local-development-secret-not-for-production");
}

export async function startSession(userId: string): Promise<void> {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setExpirationTime(`${WEEK_SECONDS}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(process.env.VERCEL || process.env.RAILWAY_ENVIRONMENT),
    path: "/",
    maxAge: WEEK_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<Account | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const key = secret();
  let userId: string | undefined;
  try {
    userId = (await jwtVerify(token, key, { algorithms: ["HS256"] })).payload.sub;
  } catch {
    return null; // Expired or tampered with: treat as signed out.
  }
  const db = await getDatabase();
  const user = await db.domain.User.findById(userId).lean();
  if (!user || (user.demoUntil && user.demoUntil <= new Date())) return null;
  return { id: user._id, name: user.name, username: user.username, color: user.color, demo: Boolean(user.demoUntil), accountRole: user.accountRole };
}
