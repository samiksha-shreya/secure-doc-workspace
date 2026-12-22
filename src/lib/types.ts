import type { JSONContent } from "@tiptap/core";

export type Role = "owner" | "editor" | "viewer";
export type ShareRole = Exclude<Role, "owner">;
export type AccountRole = "admin" | "editor" | "viewer";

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
  role: Role;
  owner: User;
  excerpt: string;
  /** HTML of the first few blocks. */
  preview: string;
  updatedAt: string;
  updatedByName: string;
  sharedWithCount: number;
}

export interface DocumentDetail {
  id: string;
  title: string;
  content: JSONContent;
  /** Increments on every content write. Clients send it back to detect conflicts. */
  version: number;
  role: Role;
  owner: User;
  updatedAt: string;
  updatedByName: string;
}

export interface Collaborator {
  user: User;
  role: Role;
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
