import { randomUUID } from "node:crypto";
import type { GroupSummary, User } from "@/lib/types";
import { assertCan } from "@/server/auth/policy";
import type { Database } from "@/server/db/client";
import { ApiError, notFound } from "@/server/http/errors";

const userView = (user: { _id: string; name: string; username: string; color: string }): User => ({
  id: user._id,
  name: user.name,
  username: user.username,
  color: user.color,
});

export async function listGroups(db: Database, actorId: string): Promise<GroupSummary[]> {
  await assertCan(db, actorId, "groups:list", undefined, "Viewers cannot list groups.");
  const groups = await db.domain.Group.find().sort({ createdAt: -1 }).lean();
  const memberIds = [...new Set(groups.flatMap((g) => g.memberIds))];
  const users = await db.domain.User.find({ _id: { $in: memberIds } }).lean();
  const userMap = new Map(users.map((u) => [u._id, userView(u)]));
  return groups.map((g) => ({
    id: g._id,
    name: g.name,
    members: g.memberIds.map((id) => userMap.get(id)).filter((u): u is User => Boolean(u)),
    createdAt: new Date(g.createdAt).toISOString(),
  }));
}

export async function createGroup(db: Database, actorId: string, name: string, memberIds: string[] = []): Promise<GroupSummary> {
  await assertCan(db, actorId, "groups:manage", undefined, "Only admins can create groups.");
  const cleanName = name.replaceAll("\0", "").trim().slice(0, 80);
  if (!cleanName) throw new ApiError(400, "Enter a group name.");
  const validMembers = memberIds.length
    ? (await db.domain.User.find({ _id: { $in: memberIds }, demoUntil: { $exists: false } }).lean()).map(userView)
    : [];
  const id = randomUUID();
  const createdAt = new Date();
  await db.domain.Group.create({
    _id: id,
    name: cleanName,
    memberIds: validMembers.map((u) => u.id),
    createdBy: actorId,
    createdAt,
  });
  return { id, name: cleanName, members: validMembers, createdAt: createdAt.toISOString() };
}

export async function addGroupMember(db: Database, actorId: string, groupId: string, userOrUsername: string): Promise<GroupSummary> {
  await assertCan(db, actorId, "groups:manage", undefined, "Only admins can modify group membership.");
  const key = userOrUsername.trim().replace(/^@/, "").toLowerCase();
  const target = await db.domain.User.findOne({
    $or: [{ _id: userOrUsername.trim() }, { username: key }],
    demoUntil: { $exists: false },
  }).lean();
  if (!target) throw new ApiError(404, "That user does not exist.");
  const updated = await db.domain.Group.findOneAndUpdate(
    { _id: groupId },
    { $addToSet: { memberIds: target._id } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw notFound();
  const users = await db.domain.User.find({ _id: { $in: updated.memberIds } }).lean();
  return {
    id: updated._id,
    name: updated.name,
    members: users.map(userView),
    createdAt: new Date(updated.createdAt).toISOString(),
  };
}

export async function removeGroupMember(db: Database, actorId: string, groupId: string, targetUserId: string): Promise<GroupSummary> {
  await assertCan(db, actorId, "groups:manage", undefined, "Only admins can modify group membership.");
  const updated = await db.domain.Group.findOneAndUpdate(
    { _id: groupId },
    { $pull: { memberIds: targetUserId } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw notFound();
  const users = await db.domain.User.find({ _id: { $in: updated.memberIds } }).lean();
  return {
    id: updated._id,
    name: updated.name,
    members: users.map(userView),
    createdAt: new Date(updated.createdAt).toISOString(),
  };
}

export async function deleteGroup(db: Database, actorId: string, groupId: string): Promise<void> {
  await assertCan(db, actorId, "groups:manage", undefined, "Only admins can delete groups.");
  const deleted = await db.domain.Group.findByIdAndDelete(groupId);
  if (!deleted) throw notFound();
  await db.domain.Document.updateMany({ "groupShares.groupId": groupId }, { $pull: { groupShares: { groupId } } });
}
