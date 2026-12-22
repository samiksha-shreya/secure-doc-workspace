import type { JSONContent } from "@tiptap/core";

export type Role = "owner" | "editor" | "viewer";
export type ShareRole = Exclude<Role, "owner">;
export type AccountRole = "admin" | "editor" | "viewer";
export type DocumentKind = "rich" | "file";
export type DocumentFileType = "pdf" | "csv" | "txt";

export interface User {
  id: string;
  name: string;
  /** Lowercase and unique. Used to sign in and to share. */
  username: string;
  color: string;
}

/** The person using the page. */
export interface Account extends User {
  demo: boolean;
  accountRole: AccountRole;
}

export interface DocumentSummary {
  id: string;
  title: string;
  kind: DocumentKind;
  fileType?: DocumentFileType;
  filename?: string;
  size?: number;
  currentVersionNumber?: number;
  role: Role;
  owner: User;
  excerpt: string;
  /** HTML of the first few blocks. */
  preview: string;
  createdAt: string;
  updatedAt: string;
  updatedByName: string;
  sharedWithCount: number;
  deletedAt?: string | null;
  deletedByName?: string | null;
  purgeAfter?: string | null;
}

export interface FileVersionSummary {
  id: string;
  number: number;
  filename: string;
  fileType: DocumentFileType;
  mimeType: string;
  size: number;
  uploadedBy: User;
  createdAt: string;
}

export interface DocumentDetail {
  id: string;
  kind: DocumentKind;
  fileType?: DocumentFileType;
  mimeType?: string;
  filename?: string;
  size?: number;
  currentVersionNumber?: number;
  title: string;
  content: JSONContent;
  /** Increments on every content write. Clients send it back to detect conflicts. */
  version: number;
  role: Role;
  owner: User;
  createdAt: string;
  updatedAt: string;
  updatedByName: string;
  deletedAt?: string | null;
  deletedByName?: string | null;
  purgeAfter?: string | null;
}

export interface Collaborator {
  user: User;
  role: Role;
}

export interface GroupShareSummary {
  groupId: string;
  groupName: string;
  role: ShareRole;
  memberCount: number;
}

export interface GroupSummary {
  id: string;
  name: string;
  members: User[];
  createdAt: string;
}

export interface ShareLinkSummary {
  id: string;
  expiresAt: string;
  createdAt: string;
  createdByName: string;
  revokedAt?: string | null;
}

export interface SyncResult {
  title: string;
  version: number;
  role: Role;
  updatedByName: string;
  updatedAt: string;
  /** Present only when the server has a newer version than the client asked about. */
  content?: JSONContent;
  present: User[];
  attachments: Attachment[];
  comments: Comment[];
}

export interface Comment {
  id: string;
  /** Null for the first comment in a thread. */
  parentId: string | null;
  quote: string;
  body: string;
  resolved: boolean;
  createdAt: string;
  author: User;
}

export interface Attachment {
  id: string;
  name: string;
  size: number;
  url: string;
}

export interface VersionSummary {
  id: string;
  title: string;
  authorName: string;
  createdAt: string;
}
