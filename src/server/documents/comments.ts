import type { Comment } from "@/lib/types";
import type { Database } from "@/server/db/client";
import { assertCan } from "@/server/auth/policy";
import { ApiError, notFound } from "@/server/http/errors";

const gone = () => new ApiError(404, "That comment no longer exists.");
export interface NewComment { id: string; parentId?: string; quote?: string; body: string }

export async function listComments(db: Database, userId: string, documentId: string): Promise<Comment[]> {
  const decision = await assertCan(db, userId, "comments:read", documentId);
  const doc = await db.domain.Document.findById(documentId).lean();
  if (!doc) throw notFound();
  if (doc.deletedAt && decision.accountRole !== "admin" && decision.documentRole !== "owner") throw notFound();
  const rows = await db.domain.Comment.find({ documentId }).sort({ createdAt: 1, _id: 1 }).lean();
  const users = await db.domain.User.find({ _id: { $in: rows.map((row) => row.authorId) } }).lean();
  const byId = new Map(users.map((user) => [user._id, user]));
  return rows.map((row) => {
    const user = byId.get(row.authorId)!;
    return { id: row._id, parentId: row.parentId ?? null, quote: row.quote, body: row.body, resolved: row.resolved,
      createdAt: new Date(row.createdAt).toISOString(), author: { id: user._id, name: user.name, username: user.username, color: user.color } };
  });
}
export async function addComment(db: Database, userId: string, documentId: string, comment: NewComment): Promise<void> {
  await assertCan(db, userId, "comments:write", documentId, "You can view this document, but not change it.");
  const body = comment.body.trim();
  if (!body) throw new ApiError(400, "Write something first.");
  if (comment.parentId) {
    const thread = await db.domain.Comment.findOneAndUpdate({ _id: comment.parentId, documentId, parentId: { $exists: false } }, { $set: { resolved: false } });
    if (!thread) throw gone();
  }
  try { await db.domain.Comment.create({ _id: comment.id, documentId, parentId: comment.parentId, authorId: userId, quote: comment.quote ?? "", body, resolved: false }); }
  catch (error) { if ((error as { code?: number }).code === 11000) throw new ApiError(409, "That comment was already added."); throw error; }
}
export async function resolveThread(db: Database, userId: string, documentId: string, threadId: string, resolved: boolean): Promise<void> {
  await assertCan(db, userId, "comments:write", documentId, "You can view this document, but not change it.");
  const result = await db.domain.Comment.updateOne({ _id: threadId, documentId, $or: [{ parentId: { $exists: false } }, { parentId: null }] }, { $set: { resolved } });
  if (!result.matchedCount) throw gone();
}
export async function deleteComment(db: Database, userId: string, documentId: string, commentId: string): Promise<void> {
  await assertCan(db, userId, "comments:write", documentId, "You can view this document, but not change it.");
  const row = await db.domain.Comment.findOne({ _id: commentId, documentId, authorId: userId }).lean();
  if (!row) throw new ApiError(403, "You can only delete your own comments.");
  await db.domain.Comment.deleteMany({ documentId, $or: [{ _id: commentId }, { parentId: commentId }] });
}
