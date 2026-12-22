import { randomBytes, randomUUID } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import { hashPassword } from "@/server/auth/passwords";
import { markdownToDocument } from "@/server/conversion/convert";
import type { Database } from "@/server/db/client";
import { ApiError } from "@/server/http/errors";
import { DEMO_DOCUMENTS } from "./content";

const MAX_DEMOS_PER_HOUR = 200;

export interface Demo { userId: string; documentIds: string[] }

/**
 * Every visitor gets a workspace of their own, so one person's edits never greet the next.
 * It's deleted a day later, when someone else starts a demo.
 */
export async function createDemo(db: Database): Promise<Demo> {
  const password = await hashPassword(randomUUID()); // Nobody signs in to these with a password.
  await deleteExpired(db);
  const recent = await db.domain.User.countDocuments({ demoUntil: { $gt: new Date(Date.now() + 23 * 60 * 60_000) } });
  if (recent / 2 >= MAX_DEMOS_PER_HOUR) throw new ApiError(429, "The demo is busy right now. Try again soon, or create an account.");
  const tag = randomBytes(4).toString("hex");
  const people = { guest: randomUUID(), maya: randomUUID() };
  const demoUntil = new Date(Date.now() + 24 * 60 * 60_000);
  await db.domain.User.insertMany([
    { _id: people.guest, name: "Guest", username: `guest-${tag}`, color: "#1f5f8b", passwordHash: password, accountRole: "editor", demoUntil },
    { _id: people.maya, name: "Maya Lind", username: `maya-${tag}`, color: "#8b2f5c", passwordHash: password, accountRole: "editor", demoUntil },
  ]);
  const documentIds: string[] = [];
  for (const { title, owner, role, hoursAgo, markdown, comment } of DEMO_DOCUMENTS) {
    const thread = randomUUID();
    const content = markdownToDocument(markdown);
    if (comment) markQuote(content, comment.quote, thread);
    const id = randomUUID();
    const shares = role ? [{ userId: owner === "guest" ? people.maya : people.guest, role, createdAt: new Date() }] : [];
    await db.domain.Document.create({ _id: id, ownerId: people[owner], title, content, updatedBy: people.maya, version: 1, shares,
      createdAt: new Date(Date.now() - hoursAgo * 60 * 60_000), updatedAt: new Date(Date.now() - hoursAgo * 60 * 60_000), versions: [] });
    documentIds.push(id);
    if (comment) await db.domain.Comment.insertMany([
      { _id: thread, documentId: id, authorId: people.maya, quote: comment.quote, body: comment.body, resolved: false, createdAt: new Date(Date.now() - 50 * 60_000) },
      { _id: randomUUID(), documentId: id, parentId: thread, authorId: people.guest, quote: "", body: comment.reply, resolved: false, createdAt: new Date(Date.now() - 40 * 60_000) },
    ]);
  }
  return { userId: people.guest, documentIds };
}

/** Highlights the first text that matches exactly, the way the editor marks a comment. */
function markQuote(node: JSONContent, quote: string, id: string): boolean {
  if (node.text === quote) {
    node.marks = [...(node.marks ?? []), { type: "comment", attrs: { id } }];
    return true;
  }
  return node.content?.some((child) => markQuote(child, quote, id)) ?? false;
}

/** Demo accounts can't join other people's documents, so removing their own documents removes every trace. */
async function deleteExpired(db: Database) {
  const users = await db.domain.User.find({ demoUntil: { $lt: new Date() } }, { _id: 1 }).lean();
  const ids = users.map((user) => user._id);
  if (!ids.length) return;
  const docs = await db.domain.Document.find({ ownerId: { $in: ids } }, { _id: 1 }).lean();
  const documentIds = docs.map((doc) => doc._id);
  await Promise.all([db.domain.Document.deleteMany({ _id: { $in: documentIds } }), db.domain.Comment.deleteMany({ documentId: { $in: documentIds } }), db.domain.File.deleteMany({ documentId: { $in: documentIds } }), db.domain.User.deleteMany({ _id: { $in: ids } })]);
}
