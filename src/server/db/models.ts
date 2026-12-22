import { Schema, type Connection, type Model } from "mongoose";
import { randomUUID } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import type { AccountRole, DocumentFileType, DocumentKind } from "@/lib/types";

export interface UserRecord {
  _id: string;
  name: string;
  username: string;
  color: string;
  passwordHash: string;
  accountRole: AccountRole;
  failedLogins: number;
  lockedUntil?: Date;
  demoUntil?: Date;
}
export interface ShareRecord { userId: string; role: "viewer" | "editor"; createdAt: Date }
export interface GroupShareRecord { groupId: string; role: "viewer" | "editor"; createdAt: Date }
export interface VersionSnapshot { _id: string; title: string; content: JSONContent; authorId: string; createdAt: Date }
export interface DocumentRecord {
  _id: string;
  kind: DocumentKind;
  fileType?: DocumentFileType;
  mimeType?: string;
  filename?: string;
  size?: number;
  currentVersionNumber?: number;
  ownerId: string;
  title: string;
  content: JSONContent;
  version: number;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
  shares: ShareRecord[];
  groupShares: GroupShareRecord[];
  versions: VersionSnapshot[];
  deletedAt?: Date | null;
  deletedBy?: string | null;
  purgeAfter?: Date | null;
}
export interface GroupRecord { _id: string; name: string; memberIds: string[]; createdBy: string; createdAt: Date }
export interface VersionRecord {
  _id: string;
  documentId: string;
  number: number;
  filename: string;
  fileType: DocumentFileType;
  mimeType: string;
  size: number;
  storageKey: string;
  uploadedBy: string;
  createdAt: Date;
}
export interface ShareLinkRecord {
  _id: string;
  documentId: string;
  tokenHash: string;
  createdBy: string;
  expiresAt: Date;
  revokedAt?: Date | null;
  createdAt: Date;
}
export interface FileRecord { _id: string; documentId: string; kind: "image" | "attachment"; name: string; type: string; size: number; data: Buffer; addedBy: string; addedAt: Date }
export interface CommentRecord { _id: string; documentId: string; parentId?: string; authorId: string; quote: string; body: string; resolved: boolean; createdAt: Date }
export interface PresenceRecord { documentId: string; userId: string; lastSeen: Date }

const userSchema = new Schema<UserRecord>({
  _id: { type: String, default: () => randomUUID() },
  name: { type: String, required: true },
  username: { type: String, required: true, lowercase: true, unique: true },
  color: { type: String, required: true },
  passwordHash: { type: String, required: true },
  accountRole: { type: String, enum: ["admin", "editor", "viewer"], default: "viewer", required: true },
  failedLogins: { type: Number, default: 0 },
  lockedUntil: Date,
  demoUntil: Date,
}, { versionKey: false });

const documentSchema = new Schema<DocumentRecord>({
  _id: { type: String, default: () => randomUUID() },
  kind: { type: String, enum: ["rich", "file"], default: "rich", required: true },
  fileType: { type: String, enum: ["pdf", "csv", "txt"] },
  mimeType: String,
  filename: String,
  size: Number,
  currentVersionNumber: Number,
  ownerId: { type: String, required: true, index: true },
  title: { type: String, required: true },
  content: { type: Schema.Types.Mixed, required: true },
  version: { type: Number, default: 1 },
  updatedBy: { type: String, required: true },
  shares: { type: [new Schema({ userId: String, role: String, createdAt: Date }, { _id: false })], default: [] },
  groupShares: { type: [new Schema({ groupId: String, role: String, createdAt: Date }, { _id: false })], default: [] },
  versions: { type: [new Schema({ _id: String, title: String, content: Schema.Types.Mixed, authorId: String, createdAt: Date }, { _id: false })], default: [] },
  deletedAt: { type: Date, default: null, index: true },
  deletedBy: { type: String, default: null },
  purgeAfter: { type: Date, default: null, index: true },
}, { timestamps: true, versionKey: false });
documentSchema.index({ "shares.userId": 1, updatedAt: -1 });
documentSchema.index({ "groupShares.groupId": 1, updatedAt: -1 });
documentSchema.index({ ownerId: 1, deletedAt: 1, updatedAt: -1 });

const versionSchema = new Schema<VersionRecord>({
  _id: { type: String, default: () => randomUUID() },
  documentId: { type: String, required: true, index: true },
  number: { type: Number, required: true },
  filename: { type: String, required: true },
  fileType: { type: String, enum: ["pdf", "csv", "txt"], required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  storageKey: { type: String, required: true },
  uploadedBy: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
versionSchema.index({ documentId: 1, number: 1 }, { unique: true });

const shareLinkSchema = new Schema<ShareLinkRecord>({
  _id: { type: String, default: () => randomUUID() },
  documentId: { type: String, required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  createdBy: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: true },
  revokedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });

const fileSchema = new Schema<FileRecord>({
  _id: { type: String, default: () => randomUUID() },
  documentId: { type: String, required: true, index: true },
  kind: String,
  name: String,
  type: String,
  size: Number,
  data: Buffer,
  addedBy: String,
  addedAt: { type: Date, default: Date.now },
}, { versionKey: false });

const commentSchema = new Schema<CommentRecord>({
  _id: { type: String, default: () => randomUUID() },
  documentId: { type: String, required: true, index: true },
  parentId: String,
  authorId: String,
  quote: String,
  body: String,
  resolved: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });

const presenceSchema = new Schema<PresenceRecord>({
  documentId: String,
  userId: String,
  lastSeen: Date,
}, { versionKey: false });
presenceSchema.index({ documentId: 1, userId: 1 }, { unique: true });

const groupSchema = new Schema<GroupRecord>({
  _id: { type: String, default: () => randomUUID() },
  name: { type: String, required: true },
  memberIds: { type: [String], default: [] },
  createdBy: String,
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
groupSchema.index({ memberIds: 1 });

export interface Models {
  User: Model<UserRecord>;
  Document: Model<DocumentRecord>;
  Version: Model<VersionRecord>;
  ShareLink: Model<ShareLinkRecord>;
  File: Model<FileRecord>;
  Comment: Model<CommentRecord>;
  Presence: Model<PresenceRecord>;
  Group: Model<GroupRecord>;
}

export function registerModels(connection: Connection): Models {
  return {
    User: connection.model<UserRecord>("User", userSchema),
    Document: connection.model<DocumentRecord>("Document", documentSchema),
    Version: connection.model<VersionRecord>("DocumentVersion", versionSchema),
    ShareLink: connection.model<ShareLinkRecord>("ShareLink", shareLinkSchema),
    File: connection.model<FileRecord>("DocumentFile", fileSchema),
    Comment: connection.model<CommentRecord>("Comment", commentSchema),
    Presence: connection.model<PresenceRecord>("Presence", presenceSchema),
    Group: connection.model<GroupRecord>("Group", groupSchema),
  };
}
