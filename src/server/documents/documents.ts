import type { JSONContent } from "@tiptap/core";
import { documentText, EMPTY_DOCUMENT, isValidDocument } from "@/lib/editor/document-schema";
import type {
  Collaborator, DocumentDetail, DocumentSummary, Role, ShareRole, SyncResult, User, VersionSummary,
} from "@/lib/types";
import type { Database, Queryable } from "@/server/db/client";
import { previewHtml } from "./preview";
import { ApiError, notFound } from "@/server/http/errors";

/** Below the 4.5 MB request limit on Vercel. */
const MAX_CONTENT_BYTES = 4 * 1024 * 1024;
const MAX_TITLE_LENGTH = 200;
/** One person typing continuously produces at most one history entry per interval. */
const SNAPSHOT_INTERVAL = "5 minutes";
const PRESENCE_WINDOW = "12 seconds";
const MAX_VERSIONS_LISTED = 50;

const OWNER_JSON = `json_build_object('id', o.id, 'name', o.name, 'username', o.username, 'color', o.color)`;
const iso = (value: unknown) => new Date(value as string | Date).toISOString();

// --- Access -----------------------------------------------------------------

/**
 * Every operation on a document goes through here. People without access get the
 * same 404 as a missing document, so IDs can't be probed.
 */
export async function requireRole(db: Queryable, documentId: string, userId: string, allowed: Role[]): Promise<Role> {
  const [row] = await db.query<{ role: Role | null }>(
    `SELECT CASE WHEN d.owner_id = $2 THEN 'owner' ELSE s.role END AS role
     FROM documents d
     LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $2
     WHERE d.id = $1`,
    [documentId, userId],
  );
  if (!row?.role) throw notFound();
  if (!allowed.includes(row.role)) {
    throw new ApiError(
      403,
      allowed.includes("editor") ? "You can view this document, but not change it." : "Only the owner can do that.",
    );
  }
  return row.role;
}

const ANY: Role[] = ["owner", "editor", "viewer"];
const CAN_EDIT: Role[] = ["owner", "editor"];
const OWNER_ONLY: Role[] = ["owner"];

// --- Validation -------------------------------------------------------------

function cleanTitle(title: string): string {
  const clean = title.replaceAll("\0", "").replace(/\s+/g, " ").trim();
  if (!clean) throw new ApiError(400, "A document needs a title.");
  if (clean.length > MAX_TITLE_LENGTH) throw new ApiError(400, `Titles can be up to ${MAX_TITLE_LENGTH} characters.`);
  return clean;
}

function checkedContent(content: unknown): string {
  if (!isValidDocument(content)) throw new ApiError(400, "That isn't valid document content.");
  const json = JSON.stringify(content);
  // Postgres can't store NUL. The lookbehind skips a typed backslash followed by "u0000".
  if (/(?<!\\)(?:\\\\)*\\u0000/.test(json)) throw new ApiError(400, "That isn't valid document content.");
  if (Buffer.byteLength(json) > MAX_CONTENT_BYTES) {
    throw new ApiError(413, "This document is too large to save. Split it into smaller documents.");
  }
  return json;
}

// --- Documents --------------------------------------------------------------

/** Preview text, without repeating the title when the body starts with it. */
function excerpt(title: string, content: JSONContent): string {
  const text = documentText(content);
  return (text.startsWith(title) ? text.slice(title.length).trim() : text).slice(0, 160);
}

export async function listDocuments(db: Queryable, userId: string): Promise<DocumentSummary[]> {
  const rows = await db.query<{
    id: string; title: string; role: Role; owner: User; content: JSONContent;
    updated_at: unknown; updated_by_name: string; shared_count: number;
  }>(
    `SELECT d.id, d.title, d.content, d.updated_at, e.name AS updated_by_name, ${OWNER_JSON} AS owner,
            CASE WHEN d.owner_id = $1 THEN 'owner' ELSE s.role END AS role,
            (SELECT count(*)::int FROM document_shares c WHERE c.document_id = d.id) AS shared_count
     FROM documents d
     JOIN users o ON o.id = d.owner_id
     JOIN users e ON e.id = d.updated_by
     LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $1
     WHERE d.owner_id = $1 OR s.user_id IS NOT NULL
     ORDER BY d.updated_at DESC`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    role: row.role,
    owner: row.owner,
    excerpt: excerpt(row.title, row.content),
    preview: previewHtml(row.content),
    updatedAt: iso(row.updated_at),
    updatedByName: row.updated_by_name,
    sharedWithCount: row.shared_count,
  }));
}

export async function createDocument(
  db: Queryable,
  userId: string,
  input: { id?: string; title?: string; content?: unknown } = {},
): Promise<{ id: string }> {
  const [row] = await db.query<{ id: string }>(
    `INSERT INTO documents (id, owner_id, title, content, updated_by)
     VALUES (coalesce($4::uuid, gen_random_uuid()), $1, $2, $3::jsonb, $1) RETURNING id`,
    [userId, cleanTitle(input.title ?? "Untitled document"), checkedContent(input.content ?? EMPTY_DOCUMENT), input.id ?? null],
  );
  return row;
}

export async function getDocument(db: Queryable, userId: string, id: string): Promise<DocumentDetail> {
  const role = await requireRole(db, id, userId, ANY);
  const [row] = await db.query<{
    title: string; content: JSONContent; version: number; owner: User; updated_at: unknown; updated_by_name: string;
  }>(
    `SELECT d.title, d.content, d.version, d.updated_at, e.name AS updated_by_name, ${OWNER_JSON} AS owner
     FROM documents d JOIN users o ON o.id = d.owner_id JOIN users e ON e.id = d.updated_by
     WHERE d.id = $1`,
    [id],
  );
  if (!row) throw notFound();
  return {
    id, role,
    title: row.title,
    content: row.content,
    version: row.version,
    owner: row.owner,
    updatedAt: iso(row.updated_at),
    updatedByName: row.updated_by_name,
  };
}

export async function renameDocument(db: Queryable, userId: string, id: string, title: string): Promise<void> {
  await requireRole(db, id, userId, CAN_EDIT);
  await db.query("UPDATE documents SET title = $2, updated_at = now() WHERE id = $1", [id, cleanTitle(title)]);
}

export async function deleteDocument(db: Queryable, userId: string, id: string): Promise<void> {
  await requireRole(db, id, userId, OWNER_ONLY);
  await db.query("DELETE FROM documents WHERE id = $1", [id]);
}

/**
 * Writes content only if the caller edited the latest version; otherwise 409.
 * `overwrite` marks a deliberate "keep mine" after a conflict, and always
 * preserves the text being replaced in version history.
 */
export async function saveContent(
  db: Database,
  userId: string,
  id: string,
  input: { content: unknown; baseVersion: number; overwrite?: boolean },
): Promise<{ version: number; updatedAt: string }> {
  const json = checkedContent(input.content);
  return db.transaction(async (tx) => {
    await requireRole(tx, id, userId, CAN_EDIT);
    return replaceContent(tx, userId, id, json, input.baseVersion, input.overwrite ?? false);
  });
}

async function replaceContent(
  tx: Queryable, userId: string, id: string, json: string, baseVersion: number | null, forceSnapshot: boolean,
) {
  // The row lock serialises concurrent savers, so exactly one wins each version.
  const [current] = await tx.query<{ version: number; updated_by: string; updated_by_name: string }>(
    `SELECT d.version, d.updated_by, u.name AS updated_by_name
     FROM documents d JOIN users u ON u.id = d.updated_by WHERE d.id = $1 FOR UPDATE OF d`,
    [id],
  );
  if (!current) throw notFound();
  if (baseVersion !== null && current.version !== baseVersion) {
    throw new ApiError(409, `${current.updated_by_name} saved changes while you were editing.`, {
      currentVersion: current.version,
    });
  }
  // Keep the outgoing text when the author changes, on request, or once per interval.
  await tx.query(
    `INSERT INTO document_versions (document_id, title, content, author_id, created_at)
     SELECT d.id, d.title, d.content, d.updated_by, d.updated_at FROM documents d
     WHERE d.id = $1 AND ($2 OR d.updated_by <> $3 OR NOT EXISTS (
       SELECT 1 FROM document_versions v
       WHERE v.document_id = d.id AND v.created_at > now() - interval '${SNAPSHOT_INTERVAL}'))`,
    [id, forceSnapshot, userId],
  );
  const [saved] = await tx.query<{ version: number; updated_at: unknown }>(
    `UPDATE documents SET content = $2::jsonb, version = version + 1, updated_at = now(), updated_by = $3
     WHERE id = $1 RETURNING version, updated_at`,
    [id, json, userId],
  );
  return { version: saved.version, updatedAt: iso(saved.updated_at) };
}

/** Heartbeat: records that this person is here and returns anything they're missing. */
export async function syncDocument(
  db: Queryable, userId: string, id: string, knownVersion: number,
): Promise<Omit<SyncResult, "attachments" | "comments">> {
  const role = await requireRole(db, id, userId, ANY);
  const [document] = await db.query<{
    title: string; version: number; updated_at: unknown; updated_by_name: string; content: JSONContent | null;
  }>(
    `SELECT d.title, d.version, d.updated_at, u.name AS updated_by_name,
            CASE WHEN d.version > $2 THEN d.content END AS content
     FROM documents d JOIN users u ON u.id = d.updated_by WHERE d.id = $1`,
    [id, knownVersion],
  );
  if (!document) throw notFound();
  await db.query(
    `INSERT INTO presence (document_id, user_id, last_seen) VALUES ($1, $2, now())
     ON CONFLICT (document_id, user_id) DO UPDATE SET last_seen = now()`,
    [id, userId],
  );
  const present = await db.query<User>(
    `SELECT u.id, u.name, u.username, u.color FROM presence p JOIN users u ON u.id = p.user_id
     WHERE p.document_id = $1 AND p.user_id <> $2 AND p.last_seen > now() - interval '${PRESENCE_WINDOW}'
     ORDER BY u.name`,
    [id, userId],
  );
  return {
    title: document.title,
    version: document.version,
    role,
    updatedByName: document.updated_by_name,
    updatedAt: iso(document.updated_at),
    content: document.content ?? undefined,
    present,
  };
}

// --- Sharing ----------------------------------------------------------------

export async function listCollaborators(db: Queryable, userId: string, id: string): Promise<Collaborator[]> {
  await requireRole(db, id, userId, ANY);
  const rows = await db.query<User & { role: Role }>(
    `SELECT u.id, u.name, u.username, u.color, 'owner' AS role
     FROM documents d JOIN users u ON u.id = d.owner_id WHERE d.id = $1
     UNION ALL
     SELECT u.id, u.name, u.username, u.color, s.role
     FROM document_shares s JOIN users u ON u.id = s.user_id WHERE s.document_id = $1`,
    [id],
  );
  return rows.map(({ role, ...user }) => ({ role, user }));
}

/** Grants access, or changes the role of someone who already has it. */
export async function shareDocument(
  db: Queryable, userId: string, id: string, username: string, role: ShareRole,
): Promise<void> {
  await requireRole(db, id, userId, OWNER_ONLY);
  const [target] = await db.query<{ id: string }>("SELECT id FROM users WHERE username = lower($1) AND demo_until IS NULL", [username.trim().replace(/^@/, "")]);
  if (!target) throw new ApiError(404, `Nobody on Inkwell is called "${username.trim()}". Check the spelling, or ask them to sign up.`);
  if (target.id === userId) throw new ApiError(400, "You already own this document.");
  await db.query(
    `INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, $3)
     ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role`,
    [id, target.id, role],
  );
}

/** Owners can remove anyone; everyone else can only remove themselves. */
export async function removeCollaborator(
  db: Queryable, userId: string, id: string, targetUserId: string,
): Promise<void> {
  await requireRole(db, id, userId, targetUserId === userId ? ANY : OWNER_ONLY);
  await db.query("DELETE FROM document_shares WHERE document_id = $1 AND user_id = $2", [id, targetUserId]);
  await db.query("DELETE FROM presence WHERE document_id = $1 AND user_id = $2", [id, targetUserId]);
}

// --- Version history --------------------------------------------------------

export async function listVersions(db: Queryable, userId: string, id: string): Promise<VersionSummary[]> {
  await requireRole(db, id, userId, CAN_EDIT);
  const rows = await db.query<{ id: string; title: string; author_name: string; created_at: unknown }>(
    `SELECT v.id, v.title, u.name AS author_name, v.created_at
     FROM document_versions v JOIN users u ON u.id = v.author_id
     WHERE v.document_id = $1 ORDER BY v.created_at DESC LIMIT ${MAX_VERSIONS_LISTED}`,
    [id],
  );
  return rows.map((row) => ({
    id: row.id, title: row.title, authorName: row.author_name, createdAt: iso(row.created_at),
  }));
}

export async function getVersion(
  db: Queryable, userId: string, id: string, versionId: string,
): Promise<{ content: JSONContent }> {
  await requireRole(db, id, userId, CAN_EDIT);
  const [row] = await db.query<{ content: JSONContent }>(
    "SELECT content FROM document_versions WHERE id = $1 AND document_id = $2",
    [versionId, id],
  );
  if (!row) throw new ApiError(404, "That version no longer exists.");
  return row;
}

/** Keeps a draft that lost a conflict, so choosing the other version never discards it. */
export async function keepDraft(db: Queryable, userId: string, id: string, content: unknown): Promise<void> {
  await requireRole(db, id, userId, CAN_EDIT);
  await db.query(
    `INSERT INTO document_versions (document_id, title, content, author_id)
     SELECT id, title, $2::jsonb, $3 FROM documents WHERE id = $1`,
    [id, checkedContent(content), userId],
  );
}

/** Restoring is itself a new version, so it can be undone. */
export async function restoreVersion(
  db: Database, userId: string, id: string, versionId: string,
): Promise<{ version: number; updatedAt: string }> {
  return db.transaction(async (tx) => {
    const { content } = await getVersion(tx, userId, id, versionId);
    return replaceContent(tx, userId, id, JSON.stringify(content), null, true);
  });
}
