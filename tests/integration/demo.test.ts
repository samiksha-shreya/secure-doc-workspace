import { expect, it } from "vitest";
import { createDatabase } from "@/server/db/client";
import { createDemo } from "@/server/demo/workspace";
import { listComments } from "@/server/documents/comments";
import { createDocument, listDocuments, shareDocument } from "@/server/documents/documents";

it("gives each visitor a workspace of their own and deletes it after a day", async () => {
  const db = await createDatabase({});
  const demo = await createDemo(db);
  const documents = await listDocuments(db, demo.userId);
  expect(new Set(documents.map((d) => d.role))).toEqual(new Set(["owner", "editor", "viewer"]));
  const thread = (await listComments(db, demo.userId, demo.documentIds[0]))[0].id;
  expect(documents.find((d) => d.id === demo.documentIds[0])!.preview).toContain(`data-comment="${thread}"`);

  // A demo account can't be pulled into someone's real document, so it can always be deleted.
  const real = (await createDocument(db, "alice", { title: "Real" })).id;
  const [{ username }] = await db.query<{ username: string }>("SELECT username FROM users WHERE id = $1", [demo.userId]);
  await expect(shareDocument(db, "alice", real, username, "editor")).rejects.toMatchObject({ status: 404 });

  await db.query("UPDATE users SET demo_until = now() - interval '1 minute' WHERE id = $1 OR username LIKE 'maya-%'", [demo.userId]);
  const next = await createDemo(db);
  expect(await listDocuments(db, demo.userId)).toEqual([]);
  expect(await listDocuments(db, next.userId)).toHaveLength(documents.length);
  expect((await listDocuments(db, "alice")).map((d) => d.title)).toContain("Real");
});
