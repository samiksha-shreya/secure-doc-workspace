import type { Comment } from "@/lib/types";
import type { Queryable } from "@/server/db/client";
import { requireRole } from "./documents";
import { ApiError } from "@/server/http/errors";

const gone = () => new ApiError(404, "That comment no longer exists.");

export interface NewComment {
  /** Chosen by the client, which marks the text with the same ID. */
  id: string;
  /** Set for a reply. */
  parentId?: string;
  /** The text a new thread is about. */
  quote?: string;
  body: string;
}

/** Oldest first: each thread's first comment comes before its replies. */
export async function listComments(db: Queryable, userId: string, documentId: string): Promise<Comment[]> {
  await requireRole(db, documentId, userId, ["owner", "editor", "viewer"]);
  const rows = await db.query<Omit<Comment, "createdAt"> & { created_at: string | Date }>(
    `SELECT c.id, c.parent_id AS "parentId", c.quote, c.body, c.resolved, c.created_at,
            json_build_object('id', u.id, 'name', u.name, 'username', u.username, 'color', u.color) AS author
     FROM comments c JOIN users u ON u.id = c.author_id
     WHERE c.document_id = $1 ORDER BY c.created_at, c.id`,
    [documentId],
  );
  return rows.map(({ created_at, ...row }) => ({ ...row, createdAt: new Date(created_at).toISOString() }));
}

export async function addComment(db: Queryable, userId: string, documentId: string, comment: NewComment): Promise<void> {
  await requireRole(db, documentId, userId, ["owner", "editor"]);
  const body = comment.body.trim();
  if (!body) throw new ApiError(400, "Write something first.");
  if (comment.parentId) {
    // Replying reopens a resolved thread, so the reply isn't missed.
    const [thread] = await db.query(
      "UPDATE comments SET resolved = false WHERE id = $1 AND document_id = $2 AND parent_id IS NULL RETURNING id",
      [comment.parentId, documentId],
    );
    if (!thread) throw gone();
  }
  const [added] = await db.query(
    `INSERT INTO comments (id, document_id, parent_id, author_id, quote, body) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO NOTHING RETURNING id`,
    [comment.id, documentId, comment.parentId ?? null, userId, comment.quote ?? "", body],
  );
  if (!added) throw new ApiError(409, "That comment was already added.");
}

export async function resolveThread(
  db: Queryable, userId: string, documentId: string, threadId: string, resolved: boolean,
): Promise<void> {
  await requireRole(db, documentId, userId, ["owner", "editor"]);
  const [thread] = await db.query(
    "UPDATE comments SET resolved = $3 WHERE id = $1 AND document_id = $2 AND parent_id IS NULL RETURNING id",
    [threadId, documentId, resolved],
  );
  if (!thread) throw gone();
}

/** People delete their own comments. Deleting a thread's first comment removes its replies too. */
export async function deleteComment(db: Queryable, userId: string, documentId: string, commentId: string): Promise<void> {
  await requireRole(db, documentId, userId, ["owner", "editor"]);
  const [deleted] = await db.query(
    "DELETE FROM comments WHERE id = $1 AND document_id = $2 AND author_id = $3 RETURNING id",
    [commentId, documentId, userId],
  );
  if (!deleted) throw new ApiError(403, "You can only delete your own comments.");
}
