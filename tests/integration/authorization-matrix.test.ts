import { existsSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { changeAccountRole, createAccount, listAccounts } from "@/server/auth/accounts";
import { addGroupMember, createGroup, deleteGroup, removeGroupMember } from "@/server/auth/groups";
import { can, type Action } from "@/server/auth/policy";
import { createDatabase, type Database } from "@/server/db/client";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  listGroupShares,
  purgeDocument,
  purgeExpiredTrashedDocuments,
  renameDocument,
  restoreDocument,
  shareDocument,
  shareDocumentWithGroup,
  TRASH_RETENTION_MS,
} from "@/server/documents/documents";
import {
  listFileVersions,
  readFileVersionBytes,
  uploadFileDocument,
  uploadFileVersion,
} from "@/server/documents/file-documents";
import {
  createShareLink,
  listShareLinks,
  readPublicShareFile,
  resolvePublicShareLink,
  revokeShareLink,
} from "@/server/documents/share-links";

let db: Database;
const status = (code: number) => expect.objectContaining({ status: code });

beforeAll(async () => {
  db = await createDatabase({});
});

describe("authorization matrix and challenge features", () => {
  it("enforces every role against every action and hides unauthorized docs with 404", async () => {
    const bobDoc = await uploadFileDocument(db, "bob", { name: "bob-budget.csv", data: Buffer.from("a,b\n1,2\n") });
    await shareDocument(db, "bob", bobDoc.id, "david", "viewer");

    const allActions: Action[] = [
      "documents:read", "documents:edit", "documents:delete", "documents:restore", "documents:purge",
      "documents:share", "documents:share-edit", "documents:links", "files:read", "files:write",
    ];

    // Admin (Alice) is allowed on all document actions across any document.
    for (const action of allActions) {
      expect((await can(db, "alice", action, bobDoc.id)).allowed).toBe(true);
    }
    expect((await can(db, "alice", "accounts:change-role")).allowed).toBe(true);
    expect((await can(db, "alice", "groups:manage")).allowed).toBe(true);

    // Owner who is Editor (Bob) can read/edit/delete/share-viewer/links, NOT share-edit or admin actions.
    expect((await can(db, "bob", "documents:read", bobDoc.id)).allowed).toBe(true);
    expect((await can(db, "bob", "documents:edit", bobDoc.id)).allowed).toBe(true);
    expect((await can(db, "bob", "documents:delete", bobDoc.id)).allowed).toBe(true);
    expect((await can(db, "bob", "documents:share", bobDoc.id)).allowed).toBe(true);
    expect((await can(db, "bob", "documents:share-edit", bobDoc.id)).allowed).toBe(false);
    expect((await can(db, "bob", "documents:links", bobDoc.id)).allowed).toBe(true);
    expect((await can(db, "bob", "accounts:change-role")).allowed).toBe(false);
    expect((await can(db, "bob", "groups:manage")).allowed).toBe(false);

    // Editors can only share view access; granting editor is rejected with 403.
    await expect(shareDocument(db, "bob", bobDoc.id, "charlie", "editor")).rejects.toEqual(status(403));
    await shareDocument(db, "bob", bobDoc.id, "charlie", "viewer");

    // Viewer (David) can only read/download, never create, edit, share, link, or delete.
    expect((await can(db, "david", "documents:create")).allowed).toBe(false);
    expect((await can(db, "david", "documents:read", bobDoc.id)).allowed).toBe(true);
    expect((await can(db, "david", "files:read", bobDoc.id)).allowed).toBe(true);
    for (const forbidden of [
      "documents:edit", "documents:delete", "documents:restore", "documents:purge",
      "documents:share", "documents:share-edit", "documents:links", "files:write",
    ] as Action[]) {
      expect((await can(db, "david", forbidden, bobDoc.id)).allowed).toBe(false);
    }

    // Guessed IDs for unshared documents return 404 (hidden) and are invisible in lists & search.
    const secretDoc = await uploadFileDocument(db, "alice", { name: "secret-plan.txt", data: Buffer.from("top secret") });
    for (const outsider of ["bob", "charlie", "david"]) {
      const dec = await can(db, outsider, "documents:read", secretDoc.id);
      expect(dec).toMatchObject({ allowed: false, hidden: true });
      await expect(getDocument(db, outsider, secretDoc.id)).rejects.toEqual(status(404));
      await expect(readFileVersionBytes(db, outsider, secretDoc.id)).rejects.toEqual(status(404));
      await expect(listFileVersions(db, outsider, secretDoc.id)).rejects.toEqual(status(404));
      await expect(renameDocument(db, outsider, secretDoc.id, "Hijacked")).rejects.toEqual(status(404));
      await expect(deleteDocument(db, outsider, secretDoc.id)).rejects.toEqual(status(404));
      expect((await listDocuments(db, outsider, { q: "secret-plan" })).map((d) => d.id)).not.toContain(secretDoc.id);
    }
    await expect(getDocument(db, "bob", "00000000-0000-4000-8000-000000000000")).rejects.toEqual(status(404));

    // Unauthenticated user cannot access protected actions.
    expect((await can(db, null, "documents:list")).allowed).toBe(false);
    expect((await can(db, null, "documents:read", bobDoc.id)).allowed).toBe(false);
  });

  it("assigns viewer-only power to new sign-ups", async () => {
    const eve = await createAccount(db, { name: "Eve", username: "eve_signup", password: "strong-password-1" });
    expect((await db.domain.User.findById(eve.id).lean())?.accountRole).toBe("viewer");
    await expect(createDocument(db, eve.id, { title: "Blocked" })).rejects.toEqual(status(403));
    await expect(uploadFileDocument(db, eve.id, { name: "blocked.txt", data: Buffer.from("no") })).rejects.toEqual(status(403));
    await expect(listAccounts(db, eve.id)).rejects.toEqual(status(403));
  });

  it("applies mid-session role changes on the very next request", async () => {
    const target = await createAccount(db, { name: "Frank", username: "frank_role", password: "strong-password-1" });
    await expect(uploadFileDocument(db, target.id, { name: "f.txt", data: Buffer.from("hello") })).rejects.toEqual(status(403));

    // Promote Viewer -> Editor: next action succeeds without re-login.
    await changeAccountRole(db, "alice", target.id, "editor");
    const created = await uploadFileDocument(db, target.id, { name: "f.txt", data: Buffer.from("hello") });
    await renameDocument(db, target.id, created.id, "Frank Updated");

    // Demote Editor -> Viewer: next action on his own document is blocked immediately.
    await changeAccountRole(db, "alice", target.id, "viewer");
    await expect(renameDocument(db, target.id, created.id, "Should Fail")).rejects.toEqual(status(403));
    await expect(uploadFileVersion(db, target.id, created.id, { name: "f.txt", data: Buffer.from("v2") })).rejects.toEqual(status(403));
    await expect(deleteDocument(db, target.id, created.id)).rejects.toEqual(status(403));
    // Still allowed to read his document as viewer.
    expect((await getDocument(db, target.id, created.id)).role).toBe("viewer");
  });

  it("handles groups, merges direct + group grants capped by role, and revokes on removal immediately", async () => {
    const group = await createGroup(db, "alice", "Engineering", ["bob", "david"]);
    const doc = await uploadFileDocument(db, "alice", { name: "arch.txt", data: Buffer.from("v1") });

    // Bob has direct viewer, group editor -> more generous wins (editor).
    await shareDocument(db, "alice", doc.id, "bob", "viewer");
    await shareDocumentWithGroup(db, "alice", doc.id, group.id, "editor");
    expect(await listGroupShares(db, "alice", doc.id)).toHaveLength(1);

    expect((await getDocument(db, "bob", doc.id)).role).toBe("editor");
    await uploadFileVersion(db, "bob", doc.id, { name: "arch.txt", data: Buffer.from("v2-by-bob") });

    // David is in the same editor group, but capped by his Viewer account role.
    expect((await getDocument(db, "david", doc.id)).role).toBe("viewer");
    await expect(uploadFileVersion(db, "david", doc.id, { name: "arch.txt", data: Buffer.from("blocked") })).rejects.toEqual(status(403));

    // Removing David from the group removes his group-derived access immediately.
    await removeGroupMember(db, "alice", group.id, "david");
    await expect(getDocument(db, "david", doc.id)).rejects.toEqual(status(404));
    expect((await listDocuments(db, "david")).map((d) => d.id)).not.toContain(doc.id);

    // Non-admins cannot create/modify/delete groups.
    await expect(createGroup(db, "bob", "Rogue")).rejects.toEqual(status(403));
    await expect(addGroupMember(db, "bob", group.id, "charlie")).rejects.toEqual(status(403));
    await expect(deleteGroup(db, "bob", group.id)).rejects.toEqual(status(403));

    // Deleting group removes group access for Bob, falling back to his direct viewer share.
    await deleteGroup(db, "alice", group.id);
    expect((await getDocument(db, "bob", doc.id)).role).toBe("viewer");
  });

  it("supports soft delete to trash, collaborator visibility, restore with versions/shares, and 7-day auto-purge", async () => {
    const doc = await uploadFileDocument(db, "bob", { name: "roadmap.txt", data: Buffer.from("v1") });
    await uploadFileVersion(db, "bob", doc.id, { name: "roadmap.txt", data: Buffer.from("v2") });
    await shareDocument(db, "bob", doc.id, "david", "viewer");
    const group = await createGroup(db, "alice", "Product", ["charlie"]);
    await shareDocumentWithGroup(db, "alice", doc.id, group.id, "editor");

    const deletedAt = new Date();
    await deleteDocument(db, "bob", doc.id, deletedAt);

    // Removed from active docs list.
    expect((await listDocuments(db, "bob")).map((d) => d.id)).not.toContain(doc.id);
    expect((await listDocuments(db, "david")).map((d) => d.id)).not.toContain(doc.id);

    // Collaborators see name, deletedBy, deletedAt in trash list, but get 404 on content/download.
    const davidTrash = (await listDocuments(db, "david", { scope: "trash" })).find((d) => d.id === doc.id);
    expect(davidTrash).toMatchObject({ title: "roadmap.txt", deletedByName: "Bob", deletedAt: deletedAt.toISOString(), excerpt: "" });
    await expect(getDocument(db, "david", doc.id)).rejects.toEqual(status(404));
    await expect(readFileVersionBytes(db, "charlie", doc.id)).rejects.toEqual(status(404));
    await expect(restoreDocument(db, "charlie", doc.id)).rejects.toEqual(status(403));

    // Owner and Admin can view trashed content and restore it.
    expect((await getDocument(db, "bob", doc.id)).deletedByName).toBe("Bob");
    expect((await getDocument(db, "alice", doc.id)).deletedByName).toBe("Bob");
    await restoreDocument(db, "bob", doc.id);

    // Versions and sharing (direct + group) come back intact.
    expect((await listFileVersions(db, "david", doc.id)).map((v) => v.number)).toEqual([2, 1]);
    expect((await getDocument(db, "charlie", doc.id)).role).toBe("editor");

    // Soft-delete again and simulate 7 days passing -> auto-purge deletes DB + disk files.
    const t0 = new Date();
    await deleteDocument(db, "bob", doc.id, t0);
    const diskFolder = path.resolve(process.cwd(), ".data", "uploads", db.name.replace(/[^a-zA-Z0-9_-]/g, "_"), doc.id);
    expect(existsSync(diskFolder)).toBe(true);

    expect(await purgeExpiredTrashedDocuments(db, new Date(t0.getTime() + TRASH_RETENTION_MS - 1000))).toBe(0);
    expect(await purgeExpiredTrashedDocuments(db, new Date(t0.getTime() + TRASH_RETENTION_MS + 1000))).toBe(1);
    expect(existsSync(diskFolder)).toBe(false);
    expect(await db.domain.Document.findById(doc.id)).toBeNull();
    expect(await db.domain.Version.countDocuments({ documentId: doc.id })).toBe(0);

    // Manual permanent delete also removes disk files immediately.
    const doc2 = await uploadFileDocument(db, "bob", { name: "temp.txt", data: Buffer.from("bye") });
    const folder2 = path.resolve(process.cwd(), ".data", "uploads", db.name.replace(/[^a-zA-Z0-9_-]/g, "_"), doc2.id);
    expect(existsSync(folder2)).toBe(true);
    await purgeDocument(db, "bob", doc2.id);
    expect(existsSync(folder2)).toBe(false);
  });

  it("manages temporary view-only links with hashed tokens, expiry, and early revocation", async () => {
    const doc = await uploadFileDocument(db, "bob", { name: "public-memo.txt", data: Buffer.from("hello external viewer") });
    await shareDocument(db, "bob", doc.id, "david", "viewer");

    // Viewers cannot create/list links.
    await expect(createShareLink(db, "david", doc.id, 15)).rejects.toEqual(status(403));
    await expect(listShareLinks(db, "david", doc.id)).rejects.toEqual(status(403));

    const t0 = new Date("2026-12-22T10:00:00Z");
    const link = await createShareLink(db, "bob", doc.id, 15, t0);
    const stored = await db.domain.ShareLink.findById(link.id).lean();
    expect(stored?.tokenHash).not.toBe(link.token);

    // Active link serves document content & bytes.
    const resolved = await resolvePublicShareLink(db, link.token, new Date(t0.getTime() + 5 * 60_000));
    expect(resolved.title).toBe("public-memo.txt");
    expect(resolved.textContent).toBe("hello external viewer");
    const file = await readPublicShareFile(db, link.token, new Date(t0.getTime() + 5 * 60_000));
    expect(file.data.toString()).toBe("hello external viewer");

    // Active list includes it before expiry.
    expect((await listShareLinks(db, "bob", doc.id, new Date(t0.getTime() + 5 * 60_000))).map((l) => l.id)).toContain(link.id);

    // After expiry, returns 410 Link expired.
    await expect(resolvePublicShareLink(db, link.token, new Date(t0.getTime() + 16 * 60_000))).rejects.toMatchObject({
      status: 410,
      message: "Link expired",
    });

    // Early revocation immediately returns 410 Link expired and removes from active list.
    const link2 = await createShareLink(db, "bob", doc.id, 60, t0);
    await revokeShareLink(db, "bob", doc.id, link2.id);
    expect((await listShareLinks(db, "bob", doc.id, t0)).map((l) => l.id)).not.toContain(link2.id);
    await expect(resolvePublicShareLink(db, link2.token, t0)).rejects.toMatchObject({
      status: 410,
      message: "Link expired",
    });
  });
});
