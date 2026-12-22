import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type Database } from "@/server/db/client";
import {
  createDocument, deleteDocument, getDocument, getVersion, keepDraft, listCollaborators, listDocuments, listVersions,
  removeCollaborator, renameDocument, restoreVersion, saveContent, shareDocument, syncDocument,
} from "@/server/documents/documents";

// Runs the real SQL against an in-memory Postgres: nothing is mocked.
let db: Database;
beforeAll(async () => {
  db = await createDatabase({});
});

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const status = (code: number) => expect.objectContaining({ status: code });

async function aliceDocument(text = "original") {
  return (await createDocument(db, "alice", { title: "Plan", content: doc(text) })).id;
}

describe("access control", () => {
  it("hides a document from people it isn't shared with", async () => {
    const id = await aliceDocument();
    await expect(getDocument(db, "sam", id)).rejects.toEqual(status(404));
    await expect(syncDocument(db, "sam", id, 0)).rejects.toEqual(status(404));
    expect((await listDocuments(db, "sam")).map((d) => d.id)).not.toContain(id);
  });

  it("lets a viewer read but not rename, edit, share, delete or see history", async () => {
    const id = await aliceDocument();
    await shareDocument(db, "alice", id, "priya", "viewer");

    expect((await getDocument(db, "priya", id)).role).toBe("viewer");
    await expect(renameDocument(db, "priya", id, "Mine")).rejects.toEqual(status(403));
    await expect(saveContent(db, "priya", id, { content: doc("x"), baseVersion: 1 })).rejects.toEqual(status(403));
    await expect(shareDocument(db, "priya", id, "sam", "editor")).rejects.toEqual(status(403));
    await expect(deleteDocument(db, "priya", id)).rejects.toEqual(status(403));
    await expect(listVersions(db, "priya", id)).rejects.toEqual(status(403));
  });

  it("lets an editor change content but not sharing or deletion", async () => {
    const id = await aliceDocument();
    await shareDocument(db, "alice", id, "BEN", "editor");

    await saveContent(db, "ben", id, { content: doc("from ben"), baseVersion: 1 });
    expect((await getDocument(db, "alice", id)).updatedByName).toBe("Ben Ortiz");
    await expect(shareDocument(db, "ben", id, "sam", "viewer")).rejects.toEqual(status(403));
    await expect(removeCollaborator(db, "ben", id, "alice")).rejects.toEqual(status(403));
    await expect(deleteDocument(db, "ben", id)).rejects.toEqual(status(403));
  });

  it("applies role changes and removal immediately", async () => {
    const id = await aliceDocument();
    await shareDocument(db, "alice", id, "ben", "editor");
    await shareDocument(db, "alice", id, "ben", "viewer");
    expect(await listCollaborators(db, "alice", id)).toHaveLength(2);
    await expect(saveContent(db, "ben", id, { content: doc("x"), baseVersion: 1 })).rejects.toEqual(status(403));

    await removeCollaborator(db, "alice", id, "ben");
    await expect(getDocument(db, "ben", id)).rejects.toEqual(status(404));
  });

  it("rejects sharing with yourself or an unknown username", async () => {
    const id = await aliceDocument();
    await expect(shareDocument(db, "alice", id, "alice", "editor")).rejects.toEqual(status(400));
    await expect(shareDocument(db, "alice", id, "nobody@example.com", "editor")).rejects.toEqual(status(404));
  });

  it("separates owned from shared documents in the list", async () => {
    const id = await aliceDocument();
    await shareDocument(db, "alice", id, "ben", "editor");
    const mine = (await listDocuments(db, "alice")).find((d) => d.id === id);
    const theirs = (await listDocuments(db, "ben")).find((d) => d.id === id);
    expect(mine).toMatchObject({ role: "owner", sharedWithCount: 1 });
    expect(theirs).toMatchObject({ role: "editor", owner: { name: "Alice Chen" } });
  });
});

describe("saving", () => {
  it("rejects a stale save instead of overwriting someone else's work", async () => {
    const id = await aliceDocument();
    await shareDocument(db, "alice", id, "ben", "editor");
    await saveContent(db, "ben", id, { content: doc("ben's edit"), baseVersion: 1 });

    await expect(saveContent(db, "alice", id, { content: doc("alice's edit"), baseVersion: 1 })).rejects.toEqual(
      expect.objectContaining({ status: 409, details: { currentVersion: 2 } }),
    );
    expect((await getDocument(db, "alice", id)).content).toEqual(doc("ben's edit"));
  });

  it("lets exactly one of two simultaneous saves win", async () => {
    const id = await aliceDocument();
    const results = await Promise.allSettled(
      ["a", "b"].map((text) => saveContent(db, "alice", id, { content: doc(text), baseVersion: 1 })),
    );
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("rejects content the editor could not open", async () => {
    const id = await aliceDocument();
    for (const content of [null, "text", { type: "doc", content: [{ type: "script" }] }, { type: "paragraph" }]) {
      await expect(saveContent(db, "alice", id, { content, baseVersion: 1 })).rejects.toEqual(status(400));
    }
  });

  it("rejects unsafe links and NUL characters, but not text that looks like one", async () => {
    const id = await aliceDocument();
    const link = { type: "doc", content: [{ type: "paragraph", content: [
      { type: "text", text: "x", marks: [{ type: "link", attrs: { href: " java\tscript:alert(1)" } }] },
    ] }] };
    await expect(saveContent(db, "alice", id, { content: link, baseVersion: 1 })).rejects.toEqual(status(400));
    await expect(saveContent(db, "alice", id, { content: doc("a\0b"), baseVersion: 1 })).rejects.toEqual(status(400));
    await saveContent(db, "alice", id, { content: doc("a\\u0000b"), baseVersion: 1 });
  });

  it("accepts text formatting, but nothing that could smuggle in other styles", async () => {
    const id = await aliceDocument();
    const styled = (attrs: object, align: string | null = null) => ({ type: "doc", content: [
      { type: "paragraph", attrs: { textAlign: align }, content: [{ type: "text", text: "x", marks: [{ type: "textStyle", attrs }] }] },
    ] });
    const good = { color: "#d0453a", highlight: "rgba(240, 190, 40, 0.38)", font: "mono", size: 24 };
    await saveContent(db, "alice", id, { content: styled(good, "center"), baseVersion: 1 });
    for (const bad of [{ color: "red; position: fixed" }, { highlight: "url(https://x.example)" }, { font: "Comic" }, { size: "1px;x" }]) {
      await expect(saveContent(db, "alice", id, { content: styled(bad), baseVersion: 2 })).rejects.toEqual(status(400));
    }
    const code = { type: "doc", content: [{ type: "codeBlock", attrs: { language: "js fixed inset-0" } }] };
    await expect(saveContent(db, "alice", id, { content: code, baseVersion: 2 })).rejects.toEqual(status(400));
    await expect(saveContent(db, "alice", id, { content: styled({}, "x; y"), baseVersion: 2 })).rejects.toEqual(status(400));
  });

  it("requires a title", async () => {
    const id = await aliceDocument();
    await expect(renameDocument(db, "alice", id, "   ")).rejects.toEqual(status(400));
  });

  it("sends newer content only to clients that are behind, and reports who else is here", async () => {
    const id = await aliceDocument();
    await shareDocument(db, "alice", id, "ben", "editor");
    await syncDocument(db, "ben", id, 1);
    await saveContent(db, "ben", id, { content: doc("new"), baseVersion: 1 });

    const behind = await syncDocument(db, "alice", id, 1);
    expect(behind.content).toEqual(doc("new"));
    expect(behind.present.map((u) => u.id)).toEqual(["ben"]);
    expect((await syncDocument(db, "alice", id, 2)).content).toBeUndefined();
  });
});

describe("version history", () => {
  it("groups one person's rapid saves, and keeps the text when the author changes", async () => {
    const id = await aliceDocument("v1");
    await shareDocument(db, "alice", id, "ben", "editor");
    await saveContent(db, "alice", id, { content: doc("v2"), baseVersion: 1 });
    await saveContent(db, "alice", id, { content: doc("v3"), baseVersion: 2 });
    expect(await listVersions(db, "alice", id)).toHaveLength(1);

    await saveContent(db, "ben", id, { content: doc("v4"), baseVersion: 3 });
    const [latest] = await listVersions(db, "alice", id);
    expect(latest.authorName).toBe("Alice Chen");
    expect((await getVersion(db, "alice", id, latest.id)).content).toEqual(doc("v3"));
  });

  it("restores an old version without losing the current one", async () => {
    const id = await aliceDocument("first");
    await saveContent(db, "alice", id, { content: doc("second"), baseVersion: 1 });
    const [first] = await listVersions(db, "alice", id);
    await restoreVersion(db, "alice", id, first.id);

    expect((await getDocument(db, "alice", id)).content).toEqual(doc("first"));
    const contents = await Promise.all(
      (await listVersions(db, "alice", id)).map(async (v) => (await getVersion(db, "alice", id, v.id)).content),
    );
    expect(contents).toContainEqual(doc("second"));
  });

  it("keeps a draft that lost a conflict, for editors only", async () => {
    const id = await aliceDocument();
    await shareDocument(db, "alice", id, "priya", "viewer");
    await keepDraft(db, "alice", id, doc("my draft"));
    const [draft] = await listVersions(db, "alice", id);
    expect((await getVersion(db, "alice", id, draft.id)).content).toEqual(doc("my draft"));
    await expect(keepDraft(db, "priya", id, doc("x"))).rejects.toEqual(status(403));
  });

  it("won't read a version through a different document", async () => {
    const a = await aliceDocument();
    await saveContent(db, "alice", a, { content: doc("x"), baseVersion: 1 });
    const [version] = await listVersions(db, "alice", a);
    const b = (await createDocument(db, "ben", { title: "Other" })).id;
    await expect(getVersion(db, "ben", b, version.id)).rejects.toEqual(status(404));
  });
});
