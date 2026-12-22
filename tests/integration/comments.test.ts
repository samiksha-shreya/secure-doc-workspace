import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { addComment, deleteComment, listComments, resolveThread } from "@/server/documents/comments";
import { createDatabase, type Database } from "@/server/db/client";
import { createDocument, shareDocument } from "@/server/documents/documents";

let db: Database;
let id: string;
const status = (code: number) => expect.objectContaining({ status: code });

/** Alice owns the document, Ben edits it, Priya views it and Sam has no access. */
beforeAll(async () => {
  db = await createDatabase({});
  id = (await createDocument(db, "alice", { title: "Comments" })).id;
  await shareDocument(db, "alice", id, "bob", "editor");
  await shareDocument(db, "alice", id, "david", "viewer");
});

async function startThread() {
  const thread = { id: randomUUID(), quote: "February 10", body: "Is this final?" };
  await addComment(db, "alice", id, thread);
  return thread.id;
}
const find = async (commentId: string) => (await listComments(db, "david", id)).find((c) => c.id === commentId);

describe("comments", () => {
  it("can be read by viewers, written by editors, and stay private to the document", async () => {
    const thread = await startThread();
    expect(await find(thread)).toMatchObject({ body: "Is this final?", quote: "February 10", resolved: false, author: { name: "Alice" } });
    await expect(addComment(db, "david", id, { id: randomUUID(), body: "hi" })).rejects.toEqual(status(403));
    await expect(resolveThread(db, "david", id, thread, true)).rejects.toEqual(status(403));
    await expect(listComments(db, "charlie", id)).rejects.toEqual(status(404));

    // Having another document of your own doesn't help you reach this thread.
    const other = (await createDocument(db, "charlie", { title: "Other" })).id;
    await expect(addComment(db, "charlie", other, { id: randomUUID(), parentId: thread, body: "hi" })).rejects.toEqual(status(404));
    await expect(resolveThread(db, "charlie", other, thread, true)).rejects.toEqual(status(404));
  });

  it("reopens a resolved thread when someone replies", async () => {
    const thread = await startThread();
    await resolveThread(db, "bob", id, thread, true);
    expect((await find(thread))?.resolved).toBe(true);
    await addComment(db, "bob", id, { id: randomUUID(), parentId: thread, body: "Yes, confirmed." });
    expect((await find(thread))?.resolved).toBe(false);
  });

  it("lets people delete only their own comments, and a thread takes its replies with it", async () => {
    const thread = await startThread();
    const reply = randomUUID();
    await addComment(db, "bob", id, { id: reply, parentId: thread, body: "Yes" });
    await expect(deleteComment(db, "bob", id, thread)).rejects.toEqual(status(403));
    await deleteComment(db, "alice", id, thread);
    expect(await find(reply)).toBeUndefined();
  });

  it("refuses an empty comment", async () => {
    await expect(addComment(db, "alice", id, { id: randomUUID(), body: "  " })).rejects.toEqual(status(400));
  });
});
