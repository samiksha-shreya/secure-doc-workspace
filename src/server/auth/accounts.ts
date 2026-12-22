import type { AccountRole, User } from "@/lib/types";
import type { Queryable } from "@/server/db/client";
import { ApiError } from "@/server/http/errors";
import { hashPassword, verifyPassword } from "./passwords";

const MAX_FAILED_LOGINS = 10;
const LOCK_PERIOD = "5 minutes";
const AVATAR_COLORS = ["#9f3a1d", "#1f5f8b", "#5b4a9c", "#2f6b4a", "#8a5a00", "#8b2f5c", "#37616b"];

// Checked when the username is unknown, so both failures take the same time.
const decoyHash = hashPassword("no account has this password");

export async function createAccount(
  db: Queryable,
  input: { name: string; username: string; password: string },
): Promise<User> {
  const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  try {
    const user = await db.domain.User.create({ name: input.name, username: input.username.toLowerCase(), color,
      passwordHash: await hashPassword(input.password), accountRole: "viewer", failedLogins: 0 });
    return { id: user.id, name: user.name, username: user.username, color: user.color };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new ApiError(409, "That username is taken. Try another one.");
    throw error;
  }
}

export async function listAccounts(db: Queryable, actorId: string) {
  const actor = await db.domain.User.findById(actorId).lean();
  if (actor?.accountRole !== "admin") throw new ApiError(403, "Only admins can manage accounts.");
  const users = await db.domain.User.find({ demoUntil: { $exists: false } }).sort({ name: 1 }).lean();
  return users.map(({ _id, name, username, color, accountRole }) => ({ id: _id, name, username, color, accountRole }));
}

export async function changeAccountRole(db: Queryable, actorId: string, targetId: string, role: AccountRole) {
  const actor = await db.domain.User.findById(actorId).lean();
  if (actor?.accountRole !== "admin") throw new ApiError(403, "Only admins can manage accounts.");
  const target = await db.domain.User.findOneAndUpdate({ _id: targetId, demoUntil: { $exists: false } }, { $set: { accountRole: role } }, { returnDocument: "after" }).lean();
  if (!target) throw new ApiError(404, "That account doesn't exist.");
  return { id: target._id, name: target.name, username: target.username, color: target.color, accountRole: target.accountRole };
}

export async function signIn(db: Queryable, login: string, password: string): Promise<User> {
  // Browsers may fill in an address saved before usernames. Its first part became the username.
  const username = login.split("@")[0];
  const row = await db.domain.User.findOne({ username: username.toLowerCase() }).lean();
  if (row?.lockedUntil && row.lockedUntil > new Date()) throw new ApiError(429, "Too many failed attempts. Wait 5 minutes and try again.");
  const matches = await verifyPassword(password, row?.passwordHash ?? (await decoyHash));
  if (!row || !matches) {
    if (row) await recordFailure(db, row._id);
    throw new ApiError(401, "That username and password don't match.");
  }
  await db.domain.User.updateOne({ _id: row._id }, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } });
  return { id: row._id, name: row.name, username: row.username, color: row.color };
}

async function recordFailure(db: Queryable, userId: string) {
  const user = await db.domain.User.findById(userId);
  if (!user) return;
  user.failedLogins += 1;
  if (user.failedLogins >= MAX_FAILED_LOGINS) { user.failedLogins = 0; user.lockedUntil = new Date(Date.now() + 5 * 60_000); }
  await user.save();
}
