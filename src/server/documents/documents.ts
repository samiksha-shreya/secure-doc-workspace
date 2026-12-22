import { randomUUID } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import { documentText, EMPTY_DOCUMENT, isValidDocument } from "@/lib/editor/document-schema";
import type { Collaborator, DocumentDetail, DocumentSummary, GroupShareSummary, Role, ShareRole, SyncResult, User, VersionSummary } from "@/lib/types";
import type { Database } from "@/server/db/client";
import { assertCan, can, resolveEffectiveDocumentRole, visibleDocumentFilter, type Action } from "@/server/auth/policy";
import { deleteDocumentDiskFolder } from "@/server/storage/disk";
import { previewHtml } from "./preview";
import { ApiError, notFound } from "@/server/http/errors";

const MAX_CONTENT_BYTES = 4 * 1024 * 1024;
const MAX_TITLE_LENGTH = 200;
const SNAPSHOT_INTERVAL_MS = 5 * 60_000;
const PRESENCE_WINDOW_MS = 12_000;
const MAX_VERSIONS_LISTED = 50;
export const TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const iso = (value: Date | string) => new Date(value).toISOString();

export async function requireRole(db: Database, documentId: string, userId: string, allowed: Role[]): Promise<Role> {
  const action: Action = allowed.includes("viewer")
    ? "documents:read"
    : allowed.includes("editor")
      ? "documents:edit"
      : "documents:share";
  const decision = await can(db, userId, action, documentId);
  if (decision.hidden) throw notFound();
  if (!decision.allowed || !decision.documentRole || !allowed.includes(decision.documentRole)) {
    throw new ApiError(403, allowed.includes("editor") ? "You can view this document, but not change it." : "Only the owner can do that.");
  }
  return decision.documentRole;
}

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

export interface ListDocumentsFilter {
  q?: string;
  type?: "all" | "pdf" | "csv" | "txt" | "rich";
  scope?: "all" | "owned" | "shared" | "trash";
}

export async function listDocuments(db: Database, userId: string, filter: ListDocumentsFilter = {}): Promise<DocumentSummary[]> {
  await purgeExpiredTrashedDocuments(db);
  const baseFilter = await visibleDocumentFilter(db, userId);
  const isTrash = filter.scope === "trash";
  const query: Record<string, unknown> = {
    ...baseFilter,
    ...(isTrash ? { deletedAt: { $ne: null } } : { $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }] }),
  };
  if (filter.type && filter.type !== "all") {
    if (filter.type === "rich") {
      query.kind = { $ne: "file" };
    } else {
      query.kind = "file";
      query.fileType = filter.type;
    }
  }
  const needle = filter.q?.trim().toLowerCase();
  if (needle) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    query.$and = [...((query.$and as unknown[]) ?? []), { $or: [{ title: regex }, { filename: regex }] }];
  }

  const [actor, groups, docs] = await Promise.all([
    db.domain.User.findById(userId).lean(),
    db.domain.Group.find({ memberIds: userId }, { _id: 1 }).lean(),
    db.domain.Document.find(query).sort({ updatedAt: -1 }).lean(),
  ]);
  if (!actor) return [];
  const groupIds = new Set(groups.map((group) => group._id));
  const items = await Promise.all(docs.map(async (doc): Promise<DocumentSummary | null> => {
    const role = resolveEffectiveDocumentRole(actor.accountRole, userId, doc, groupIds);
    if (!role) return null;
    const [owner, updatedBy, deletedByUser] = await Promise.all([
      db.domain.User.findById(doc.ownerId).lean(),
      db.domain.User.findById(doc.updatedBy).lean(),
      doc.deletedBy ? db.domain.User.findById(doc.deletedBy).lean() : Promise.resolve(null),
    ]);
    if (!owner || !updatedBy) return null;
    const kind = doc.kind ?? "rich";
    const canSeeTrashedContent = !doc.deletedAt || actor.accountRole === "admin" || (actor.accountRole !== "viewer" && doc.ownerId === userId);
    return {
      id: doc._id,
      title: doc.title,
      kind,
      fileType: canSeeTrashedContent ? doc.fileType : undefined,
      filename: doc.filename,
      size: canSeeTrashedContent ? doc.size : undefined,
      currentVersionNumber: canSeeTrashedContent ? doc.currentVersionNumber : undefined,
      role,
      owner: userView(owner),
      excerpt: !canSeeTrashedContent ? "" : kind === "file" ? `${doc.fileType?.toUpperCase() ?? "FILE"} · v${doc.currentVersionNumber ?? 1}` : excerpt(doc.title, doc.content),
      preview: !canSeeTrashedContent || kind === "file" ? "" : previewHtml(doc.content),
      createdAt: iso(doc.createdAt),
      updatedAt: iso(doc.updatedAt),
      updatedByName: updatedBy.name,
      sharedWithCount: (doc.shares?.length ?? 0) + (doc.groupShares?.length ?? 0),
      deletedAt: doc.deletedAt ? iso(doc.deletedAt) : null,
      deletedByName: deletedByUser?.name ?? null,
      purgeAfter: doc.purgeAfter ? iso(doc.purgeAfter) : null,
    };
  }));
  const rows = items.filter((row): row is DocumentSummary => row !== null);
  if (filter.scope === "owned") return rows.filter((d) => d.owner.id === userId);
  if (filter.scope === "shared") return rows.filter((d) => d.owner.id !== userId);
  return rows;
}

export async function createDocument(db: Database, userId: string, input: { id?: string; title?: string; content?: unknown } = {}) {
  await assertCan(db, userId, "documents:create");
  const user = await db.domain.User.findById(userId).lean();
  if (!user) throw notFound();
  const document = await db.domain.Document.create({
    _id: input.id ?? randomUUID(),
    ownerId: userId,
    title: cleanTitle(input.title ?? "Untitled document"),
    content: checkedContent(input.content ?? EMPTY_DOCUMENT),
    updatedBy: userId,
    version: 1,
    shares: [],
    groupShares: [],
    versions: [],
  });
  return { id: document.id };
}

export async function getDocument(db: Database, userId: string, id: string): Promise<DocumentDetail> {
  const decision = await assertCan(db, userId, "documents:read", id);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc || !decision.documentRole) throw notFound();
  if (doc.deletedAt && decision.accountRole !== "admin" && decision.documentRole !== "owner") {
    throw notFound();
  }
  const [owner, updatedBy, deletedByUser] = await Promise.all([
    db.domain.User.findById(doc.ownerId).lean(),
    db.domain.User.findById(doc.updatedBy).lean(),
    doc.deletedBy ? db.domain.User.findById(doc.deletedBy).lean() : Promise.resolve(null),
  ]);
  if (!owner || !updatedBy) throw notFound();
  return {
    id,
    kind: doc.kind ?? "rich",
    fileType: doc.fileType,
    mimeType: doc.mimeType,
    filename: doc.filename,
    size: doc.size,
    currentVersionNumber: doc.currentVersionNumber,
    role: decision.documentRole,
    title: doc.title,
    content: doc.content,
    version: doc.version,
    owner: userView(owner),
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
    updatedByName: updatedBy.name,
    deletedAt: doc.deletedAt ? iso(doc.deletedAt) : null,
    deletedByName: deletedByUser?.name ?? null,
    purgeAfter: doc.purgeAfter ? iso(doc.purgeAfter) : null,
  };
}

async function hardPurgeDocumentById(db: Database, id: string): Promise<void> {
  await deleteDocumentDiskFolder(db.name, id);
  await Promise.all([
    db.domain.Document.deleteOne({ _id: id }),
    db.domain.File.deleteMany({ documentId: id }),
    db.domain.Version.deleteMany({ documentId: id }),
    db.domain.Comment.deleteMany({ documentId: id }),
    db.domain.Presence.deleteMany({ documentId: id }),
    db.domain.ShareLink.deleteMany({ documentId: id }),
  ]);
}

export async function purgeExpiredTrashedDocuments(db: Database, now = new Date()): Promise<number> {
  const expired = await db.domain.Document.find({ deletedAt: { $ne: null }, purgeAfter: { $lte: now } }, { _id: 1 }).lean();
  if (!expired.length) return 0;
  await Promise.all(expired.map((doc) => hardPurgeDocumentById(db, doc._id)));
  return expired.length;
}

export async function renameDocument(db: Database, userId: string, id: string, title: string): Promise<void> {
  const decision = await assertCan(db, userId, "documents:edit", id, "You can view this document, but not change it.");
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  if (doc.deletedAt) {
    if (decision.accountRole !== "admin" && decision.documentRole !== "owner") throw notFound();
    throw new ApiError(409, "Restore this document from trash before editing it.");
  }
  await db.domain.Document.updateOne({ _id: id }, { $set: { title: cleanTitle(title), updatedAt: new Date() } });
}

export async function deleteDocument(db: Database, userId: string, id: string, now = new Date()): Promise<void> {
  await assertCan(db, userId, "documents:delete", id, "Only the owner or an admin can do that.");
  const purgeAfter = new Date(now.getTime() + TRASH_RETENTION_MS);
  const res = await db.domain.Document.updateOne(
    { _id: id, $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }] },
    { $set: { deletedAt: now, deletedBy: userId, purgeAfter } },
  );
  if (!res.matchedCount) throw new ApiError(409, "This document is already in trash.");
}

export async function restoreDocument(db: Database, userId: string, id: string): Promise<void> {
  await assertCan(db, userId, "documents:restore", id, "Only the owner or an admin can restore documents.");
  const res = await db.domain.Document.updateOne(
    { _id: id, deletedAt: { $ne: null } },
    { $unset: { deletedAt: 1, deletedBy: 1, purgeAfter: 1 } },
  );
  if (!res.matchedCount) throw new ApiError(409, "This document is not in trash.");
}

export async function purgeDocument(db: Database, userId: string, id: string): Promise<void> {
  await assertCan(db, userId, "documents:purge", id, "Only the owner or an admin can permanently delete documents.");
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  await hardPurgeDocumentById(db, id);
}

async function replaceContent(db: Database, userId: string, id: string, content: JSONContent, baseVersion: number | null, forceSnapshot: boolean) {
  const current = await db.domain.Document.findById(id).lean();
  if (!current) throw notFound();
  if (baseVersion !== null && current.version !== baseVersion) {
    const author = await db.domain.User.findById(current.updatedBy).lean();
    throw new ApiError(409, `${author?.name ?? "Someone"} saved changes while you were editing.`, { currentVersion: current.version });
  }
  const last = current.versions?.at(-1);
  const savedAt = new Date();
  const alreadyInHistory = last ? JSON.stringify(last.content) === JSON.stringify(current.content) : false;
  // The state this save replaces, kept so it can be restored later.
  const keepPrevious = !alreadyInHistory && (forceSnapshot || !last || current.updatedBy !== userId || savedAt.getTime() - last.createdAt.getTime() >= SNAPSHOT_INTERVAL_MS);
  const versions: Record<string, unknown>[] = [];
  if (keepPrevious) versions.push({ _id: randomUUID(), title: current.title, content: current.content, authorId: current.updatedBy, createdAt: current.updatedAt });
  // A collaborator's save is credited to them, so history shows who changed the text
  // rather than only ever showing the owner.
  if (current.ownerId !== userId) versions.push({ _id: randomUUID(), title: current.title, content, authorId: userId, createdAt: savedAt });
  const update: Record<string, unknown> = { $set: { content, updatedBy: userId, updatedAt: savedAt }, $inc: { version: 1 } };
  if (versions.length) update.$push = { versions: { $each: versions } };
  const saved = await db.domain.Document.findOneAndUpdate({ _id: id, version: current.version }, update, { returnDocument: "after" }).lean();
  if (!saved) throw new ApiError(409, "Someone saved changes while you were editing.", { currentVersion: (await db.domain.Document.findById(id).lean())?.version ?? current.version });
  return { version: saved.version, updatedAt: iso(saved.updatedAt) };
}

export async function saveContent(db: Database, userId: string, id: string, input: { content: unknown; baseVersion: number; overwrite?: boolean }) {
  const decision = await assertCan(db, userId, "documents:edit", id, "You can view this document, but not change it.");
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  if (doc.deletedAt) {
    if (decision.accountRole !== "admin" && decision.documentRole !== "owner") throw notFound();
    throw new ApiError(409, "Restore this document from trash before editing it.");
  }
  return replaceContent(db, userId, id, checkedContent(input.content), input.baseVersion, input.overwrite ?? false);
}

export async function syncDocument(db: Database, userId: string, id: string, knownVersion: number): Promise<Omit<SyncResult, "attachments" | "comments">> {
  const decision = await assertCan(db, userId, "documents:read", id);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc || !decision.documentRole) throw notFound();
  if (doc.deletedAt && decision.accountRole !== "admin" && decision.documentRole !== "owner") throw notFound();
  const updatedBy = await db.domain.User.findById(doc.updatedBy).lean();
  if (!updatedBy) throw notFound();
  await db.domain.Presence.findOneAndUpdate({ documentId: id, userId }, { $set: { lastSeen: new Date() } }, { upsert: true });
  const active = await db.domain.Presence.find({ documentId: id, userId: { $ne: userId }, lastSeen: { $gt: new Date(Date.now() - PRESENCE_WINDOW_MS) } }).lean();
  const users = await db.domain.User.find({ _id: { $in: active.map((item) => item.userId) } }).lean();
  return {
    title: doc.title,
    version: doc.version,
    role: decision.documentRole,
    updatedByName: updatedBy.name,
    updatedAt: iso(doc.updatedAt),
    content: doc.version > knownVersion ? doc.content : undefined,
    present: users.map(userView).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export async function listCollaborators(db: Database, userId: string, id: string): Promise<Collaborator[]> {
  await assertCan(db, userId, "documents:read", id);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  const ids = [doc.ownerId, ...doc.shares.map((item) => item.userId)];
  const users = await db.domain.User.find({ _id: { $in: ids } }).lean();
  const roles = new Map([[doc.ownerId, "owner" as Role], ...doc.shares.map((item) => [item.userId, item.role as Role] as const)]);
  return users.map((user) => ({ user: userView(user), role: roles.get(user._id)! }));
}

export async function shareDocument(db: Database, userId: string, id: string, username: string, role: ShareRole): Promise<void> {
  await assertCan(db, userId, "documents:share", id, "Only the owner or an admin can do that.");
  if (role === "editor") {
    await assertCan(db, userId, "documents:share-edit", id, "Editors can only share view access.");
  }
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  if (doc.deletedAt) throw new ApiError(409, "Restore this document from trash before changing sharing.");
  const target = await db.domain.User.findOne({ username: username.trim().replace(/^@/, "").toLowerCase(), demoUntil: { $exists: false } }).lean();
  if (!target) throw new ApiError(404, `Nobody in this workspace is called "${username.trim()}". Check the spelling, or ask them to sign up.`);
  if (target._id === doc.ownerId) throw new ApiError(400, target._id === userId ? "You already own this document." : "That user already owns this document.");
  if (role === "editor" && target.accountRole === "viewer") {
    throw new ApiError(400, "Viewers can only be given view access.");
  }
  await db.domain.Document.updateOne({ _id: id }, { $pull: { shares: { userId: target._id } } });
  await db.domain.Document.updateOne({ _id: id }, { $push: { shares: { userId: target._id, role, createdAt: new Date() } } });
}

export async function removeCollaborator(db: Database, userId: string, id: string, targetUserId: string): Promise<void> {
  if (targetUserId === userId) {
    await assertCan(db, userId, "documents:leave", id);
  } else {
    await assertCan(db, userId, "documents:share", id, "Only the owner or an admin can do that.");
  }
  await Promise.all([
    db.domain.Document.updateOne({ _id: id }, { $pull: { shares: { userId: targetUserId } } }),
    db.domain.Presence.deleteOne({ documentId: id, userId: targetUserId }),
  ]);
}

export async function listGroupShares(db: Database, userId: string, id: string): Promise<GroupShareSummary[]> {
  await assertCan(db, userId, "documents:read", id);
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  const groupIds = (doc.groupShares ?? []).map((g) => g.groupId);
  if (!groupIds.length) return [];
  const groups = await db.domain.Group.find({ _id: { $in: groupIds } }).lean();
  const groupMap = new Map(groups.map((g) => [g._id, g]));
  return (doc.groupShares ?? [])
    .map((share) => {
      const group = groupMap.get(share.groupId);
      if (!group) return null;
      return {
        groupId: group._id,
        groupName: group.name,
        role: share.role,
        memberCount: group.memberIds.length,
      };
    })
    .filter((row): row is GroupShareSummary => row !== null);
}

export async function shareDocumentWithGroup(
  db: Database,
  userId: string,
  id: string,
  groupId: string,
  role: ShareRole,
): Promise<GroupShareSummary[]> {
  await assertCan(db, userId, "documents:share", id, "Only the owner or an admin can do that.");
  if (role === "editor") {
    await assertCan(db, userId, "documents:share-edit", id, "Editors can only share view access.");
  }
  const [doc, group] = await Promise.all([
    db.domain.Document.findById(id).lean(),
    db.domain.Group.findById(groupId).lean(),
  ]);
  if (!doc || !group) throw notFound();
  if (doc.deletedAt) throw new ApiError(409, "Restore this document from trash before changing sharing.");
  await db.domain.Document.updateOne({ _id: id }, { $pull: { groupShares: { groupId } } });
  await db.domain.Document.updateOne({ _id: id }, { $push: { groupShares: { groupId, role, createdAt: new Date() } } });
  return listGroupShares(db, userId, id);
}

export async function removeGroupShare(db: Database, userId: string, id: string, groupId: string): Promise<GroupShareSummary[]> {
  await assertCan(db, userId, "documents:share", id, "Only the owner or an admin can do that.");
  await db.domain.Document.updateOne({ _id: id }, { $pull: { groupShares: { groupId } } });
  return listGroupShares(db, userId, id);
}

export async function listVersions(db: Database, userId: string, id: string): Promise<VersionSummary[]> {
  await assertCan(db, userId, "versions:read", id, "You can view this document, but not change it.");
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  const versions = [...(doc.versions ?? [])].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, MAX_VERSIONS_LISTED);
  const users = await db.domain.User.find({ _id: { $in: versions.map((v) => v.authorId) } }).lean();
  const names = new Map(users.map((user) => [user._id, user.name]));
  return versions.map((v) => ({ id: v._id, title: v.title, authorName: names.get(v.authorId) ?? "Unknown", createdAt: iso(v.createdAt) }));
}

export async function getVersion(db: Database, userId: string, id: string, versionId: string): Promise<{ content: JSONContent }> {
  await assertCan(db, userId, "versions:read", id, "You can view this document, but not change it.");
  const doc = await db.domain.Document.findOne({ _id: id, "versions._id": versionId }, { "versions.$": 1 }).lean();
  const version = doc?.versions?.[0];
  if (!version) throw new ApiError(404, "That version no longer exists.");
  return { content: version.content };
}

export async function keepDraft(db: Database, userId: string, id: string, content: unknown): Promise<void> {
  await assertCan(db, userId, "versions:write", id, "You can view this document, but not change it.");
  const doc = await db.domain.Document.findById(id).lean();
  if (!doc) throw notFound();
  await db.domain.Document.updateOne({ _id: id }, { $push: { versions: { _id: randomUUID(), title: doc.title, content: checkedContent(content), authorId: userId, createdAt: new Date() } } });
}

export async function restoreVersion(db: Database, userId: string, id: string, versionId: string): Promise<{ version: number; updatedAt: string }> {
  await assertCan(db, userId, "versions:write", id, "You can view this document, but not change it.");
  const { content } = await getVersion(db, userId, id, versionId);
  return replaceContent(db, userId, id, content, null, true);
}
