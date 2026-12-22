import { randomUUID } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import { documentText, EMPTY_DOCUMENT, isValidDocument } from "@/lib/editor/document-schema";
import type { Collaborator, DocumentDetail, DocumentSummary, Role, ShareRole, SyncResult, User, VersionSummary } from "@/lib/types";
import type { Database } from "@/server/db/client";
import type { DocumentRecord } from "@/server/db/models";
import { previewHtml } from "./preview";
import { ApiError, notFound } from "@/server/http/errors";

const MAX_CONTENT_BYTES = 4 * 1024 * 1024;
const MAX_TITLE_LENGTH = 200;
const SNAPSHOT_INTERVAL_MS = 5 * 60_000;
const PRESENCE_WINDOW_MS = 12_000;
const MAX_VERSIONS_LISTED = 50;
const iso = (value: Date | string) => new Date(value).toISOString();

const roleOf = (document: DocumentRecord, userId: string): Role | null => document.ownerId === userId
  ? "owner" : document.shares.find((share) => share.userId === userId)?.role ?? null;

export async function requireRole(db: Database, documentId: string, userId: string, allowed: Role[]): Promise<Role> {
  const document = await db.domain.Document.findById(documentId).lean();
  const role = document && roleOf(document, userId);
  if (!role) throw notFound();
  if (!allowed.includes(role)) throw new ApiError(403, allowed.includes("editor") ? "You can view this document, but not change it." : "Only the owner can do that.");
  return role;
}
const ANY: Role[] = ["owner", "editor", "viewer"];
const CAN_EDIT: Role[] = ["owner", "editor"];
const OWNER_ONLY: Role[] = ["owner"];

function cleanTitle(title: string): string {
  const clean = title.replaceAll("\0", "").replace(/\s+/g, " ").trim();
  if (!clean) throw new ApiError(400, "A document needs a title.");
  if (clean.length > MAX_TITLE_LENGTH) throw new ApiError(400, `Titles can be up to ${MAX_TITLE_LENGTH} characters.`);
  return clean;
}
function checkedContent(content: unknown): JSONContent {
  if (!isValidDocument(content)) throw new ApiError(400, "That isn't valid document content.");
  const json = JSON.stringify(content);
  if (/(?<!\\)(?:\\\\)*\\u0000/.test(json)) throw new ApiError(400, "That isn't valid document content.");
  if (Buffer.byteLength(json) > MAX_CONTENT_BYTES) throw new ApiError(413, "This document is too large to save. Split it into smaller documents.");
  return content;
}
function excerpt(title: string, content: JSONContent): string {
  const text = documentText(content);
  return (text.startsWith(title) ? text.slice(title.length).trim() : text).slice(0, 160);
}
const userView = (user: { _id: string; name: string; username: string; color: string }): User => ({ id: user._id, name: user.name, username: user.username, color: user.color });

export async function listDocuments(db: Database, userId: string): Promise<DocumentSummary[]> {
  const docs = await db.domain.Document.find({ $or: [{ ownerId: userId }, { "shares.userId": userId }] }).sort({ updatedAt: -1 }).lean();
  return Promise.all(docs.map(async (doc) => {
    const [owner, updatedBy] = await Promise.all([db.domain.User.findById(doc.ownerId).lean(), db.domain.User.findById(doc.updatedBy).lean()]);
    if (!owner || !updatedBy) return null;
    return { id: doc._id, title: doc.title, role: roleOf(doc, userId)!, owner: userView(owner), excerpt: excerpt(doc.title, doc.content),
      preview: previewHtml(doc.content), updatedAt: iso(doc.updatedAt), updatedByName: updatedBy.name, sharedWithCount: doc.shares.length };
  })).then((rows) => rows.filter((row): row is DocumentSummary => row !== null));
}

export async function createDocument(db: Database, userId: string, input: { id?: string; title?: string; content?: unknown } = {}) {
  const user = await db.domain.User.findById(userId).lean();
  if (!user) throw notFound();
  const document = await db.domain.Document.create({ _id: input.id ?? randomUUID(), ownerId: userId, title: cleanTitle(input.title ?? "Untitled document"),
    content: checkedContent(input.content ?? EMPTY_DOCUMENT), updatedBy: userId, version: 1, shares: [], versions: [] });
  return { id: document.id };
}
export async function getDocument(db: Database, userId: string, id: string): Promise<DocumentDetail> {
  const role = await requireRole(db, id, userId, ANY);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  const [owner, updatedBy] = await Promise.all([db.domain.User.findById(doc.ownerId).lean(), db.domain.User.findById(doc.updatedBy).lean()]);
  if (!owner || !updatedBy) throw notFound();
  return { id, role, title: doc.title, content: doc.content, version: doc.version, owner: userView(owner), updatedAt: iso(doc.updatedAt), updatedByName: updatedBy.name };
}
export async function renameDocument(db: Database, userId: string, id: string, title: string): Promise<void> {
  await requireRole(db, id, userId, CAN_EDIT);
  await db.domain.Document.updateOne({ _id: id }, { $set: { title: cleanTitle(title), updatedAt: new Date() } });
}
export async function deleteDocument(db: Database, userId: string, id: string): Promise<void> {
  await requireRole(db, id, userId, OWNER_ONLY);
  await Promise.all([db.domain.Document.deleteOne({ _id: id }), db.domain.File.deleteMany({ documentId: id }), db.domain.Version.deleteMany({ documentId: id }), db.domain.Comment.deleteMany({ documentId: id }), db.domain.Presence.deleteMany({ documentId: id })]);
}

async function replaceContent(db: Database, userId: string, id: string, content: JSONContent, baseVersion: number | null, forceSnapshot: boolean) {
  const current = await db.domain.Document.findById(id).lean();
  if (!current) throw notFound();
  if (baseVersion !== null && current.version !== baseVersion) {
    const author = await db.domain.User.findById(current.updatedBy).lean();
    throw new ApiError(409, `${author?.name ?? "Someone"} saved changes while you were editing.`, { currentVersion: current.version });
  }
  const last = current.versions?.at(-1);
  const snapshot = forceSnapshot || current.updatedBy !== userId || !last || Date.now() - last.createdAt.getTime() >= SNAPSHOT_INTERVAL_MS;
  const update: Record<string, unknown> = { $set: { content, updatedBy: userId, updatedAt: new Date() }, $inc: { version: 1 } };
  if (snapshot) update.$push = { versions: { _id: randomUUID(), title: current.title, content: current.content, authorId: current.updatedBy, createdAt: current.updatedAt } };
  const saved = await db.domain.Document.findOneAndUpdate({ _id: id, version: current.version }, update, { returnDocument: "after" }).lean();
  if (!saved) throw new ApiError(409, "Someone saved changes while you were editing.", { currentVersion: (await db.domain.Document.findById(id).lean())?.version ?? current.version });
  return { version: saved.version, updatedAt: iso(saved.updatedAt) };
}
export async function saveContent(db: Database, userId: string, id: string, input: { content: unknown; baseVersion: number; overwrite?: boolean }) {
  await requireRole(db, id, userId, CAN_EDIT);
  return replaceContent(db, userId, id, checkedContent(input.content), input.baseVersion, input.overwrite ?? false);
}
export async function syncDocument(db: Database, userId: string, id: string, knownVersion: number): Promise<Omit<SyncResult, "attachments" | "comments">> {
  const role = await requireRole(db, id, userId, ANY);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  const updatedBy = await db.domain.User.findById(doc.updatedBy).lean();
  if (!updatedBy) throw notFound();
  await db.domain.Presence.findOneAndUpdate({ documentId: id, userId }, { $set: { lastSeen: new Date() } }, { upsert: true });
  const active = await db.domain.Presence.find({ documentId: id, userId: { $ne: userId }, lastSeen: { $gt: new Date(Date.now() - PRESENCE_WINDOW_MS) } }).lean();
  const users = await db.domain.User.find({ _id: { $in: active.map((item) => item.userId) } }).lean();
  return { title: doc.title, version: doc.version, role, updatedByName: updatedBy.name, updatedAt: iso(doc.updatedAt),
    content: doc.version > knownVersion ? doc.content : undefined, present: users.map(userView).sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function listCollaborators(db: Database, userId: string, id: string): Promise<Collaborator[]> {
  await requireRole(db, id, userId, ANY);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  const ids = [doc.ownerId, ...doc.shares.map((item) => item.userId)];
  const users = await db.domain.User.find({ _id: { $in: ids } }).lean();
  const roles = new Map([[doc.ownerId, "owner" as Role], ...doc.shares.map((item) => [item.userId, item.role as Role] as const)]);
  return users.map((user) => ({ user: userView(user), role: roles.get(user._id)! }));
}
export async function shareDocument(db: Database, userId: string, id: string, username: string, role: ShareRole): Promise<void> {
  await requireRole(db, id, userId, OWNER_ONLY);
  const target = await db.domain.User.findOne({ username: username.trim().replace(/^@/, "").toLowerCase(), demoUntil: { $exists: false } }).lean();
  if (!target) throw new ApiError(404, `Nobody in this workspace is called "${username.trim()}". Check the spelling, or ask them to sign up.`);
  if (target._id === userId) throw new ApiError(400, "You already own this document.");
  await db.domain.Document.updateOne({ _id: id }, { $pull: { shares: { userId: target._id } } });
  await db.domain.Document.updateOne({ _id: id }, { $push: { shares: { userId: target._id, role, createdAt: new Date() } } });
}
export async function removeCollaborator(db: Database, userId: string, id: string, targetUserId: string): Promise<void> {
  await requireRole(db, id, userId, targetUserId === userId ? ANY : OWNER_ONLY);
  await Promise.all([db.domain.Document.updateOne({ _id: id }, { $pull: { shares: { userId: targetUserId } } }), db.domain.Presence.deleteOne({ documentId: id, userId: targetUserId })]);
}
export async function listVersions(db: Database, userId: string, id: string): Promise<VersionSummary[]> {
  await requireRole(db, id, userId, CAN_EDIT);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  const versions = [...(doc.versions ?? [])].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, MAX_VERSIONS_LISTED);
  const users = await db.domain.User.find({ _id: { $in: versions.map((v) => v.authorId) } }).lean();
  const names = new Map(users.map((user) => [user._id, user.name]));
  return versions.map((v) => ({ id: v._id, title: v.title, authorName: names.get(v.authorId) ?? "Unknown", createdAt: iso(v.createdAt) }));
}
export async function getVersion(db: Database, userId: string, id: string, versionId: string): Promise<{ content: JSONContent }> {
  await requireRole(db, id, userId, CAN_EDIT);
  const doc = await db.domain.Document.findOne({ _id: id, "versions._id": versionId }, { "versions.$": 1 }).lean();
  const version = doc?.versions?.[0];
  if (!version) throw new ApiError(404, "That version no longer exists.");
  return { content: version.content };
}
export async function keepDraft(db: Database, userId: string, id: string, content: unknown): Promise<void> {
  await requireRole(db, id, userId, CAN_EDIT);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  await db.domain.Document.updateOne({ _id: id }, { $push: { versions: { _id: randomUUID(), title: doc.title, content: checkedContent(content), authorId: userId, createdAt: new Date() } } });
}
export async function restoreVersion(db: Database, userId: string, id: string, versionId: string): Promise<{ version: number; updatedAt: string }> {
  const { content } = await getVersion(db, userId, id, versionId);
  return replaceContent(db, userId, id, content, null, true);
}
