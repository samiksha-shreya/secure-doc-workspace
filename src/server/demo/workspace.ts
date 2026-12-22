import { randomBytes, randomUUID } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import { hashPassword } from "@/server/auth/passwords";
import { markdownToDocument } from "@/server/conversion/convert";
import type { Database, Queryable } from "@/server/db/client";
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
  return db.transaction(async (tx) => {
    await deleteExpired(tx);
    const [{ recent }] = await tx.query<{ recent: number }>(
      "SELECT count(*)::int / 2 AS recent FROM users WHERE demo_until > now() + interval '23 hours'",
    );
    if (recent >= MAX_DEMOS_PER_HOUR) throw new ApiError(429, "The demo is busy right now. Try again soon, or create an account.");

    const tag = randomBytes(4).toString("hex");
    const people = { guest: randomUUID(), maya: randomUUID() };
    for (const [id, name, username, color] of [
      [people.guest, "Guest", `guest-${tag}`, "#1f5f8b"],
      [people.maya, "Maya Lind", `maya-${tag}`, "#8b2f5c"],
    ]) {
      await tx.query(
        `INSERT INTO users (id, name, username, color, password_hash, demo_until)
         VALUES ($1, $2, $3, $4, $5, now() + interval '1 day')`,
        [id, name, username, color, password],
      );
    }

    const documentIds: string[] = [];
    for (const { title, owner, role, hoursAgo, markdown, comment } of DEMO_DOCUMENTS) {
      const thread = randomUUID();
      const content = markdownToDocument(markdown);
      if (comment) markQuote(content, comment.quote, thread);
      const [{ id }] = await tx.query<{ id: string }>(
        `INSERT INTO documents (owner_id, title, content, updated_by, updated_at)
         VALUES ($1, $2, $3::jsonb, $4, now() - $5 * interval '1 hour') RETURNING id`,
        [people[owner], title, JSON.stringify(content), people.maya, hoursAgo],
      );
      documentIds.push(id);
      if (role) {
        await tx.query("INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, $3)", [
          id, owner === "guest" ? people.maya : people.guest, role,
        ]);
      }
      if (comment) {
        const add = `INSERT INTO comments (id, document_id, parent_id, author_id, quote, body, created_at)
                     VALUES ($1, $2, $3, $4, $5, $6, now() - $7 * interval '1 minute')`;
        await tx.query(add, [thread, id, null, people.maya, comment.quote, comment.body, 50]);
        await tx.query(add, [randomUUID(), id, thread, people.guest, "", comment.reply, 40]);
      }
    }
    return { userId: people.guest, documentIds };
  });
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
async function deleteExpired(tx: Queryable) {
  await tx.query("DELETE FROM documents WHERE owner_id IN (SELECT id FROM users WHERE demo_until < now())");
  await tx.query("DELETE FROM users WHERE demo_until < now()");
}
