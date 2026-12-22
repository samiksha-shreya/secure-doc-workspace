import { beforeAll, describe, expect, it } from "vitest";
import { changeAccountRole, createAccount, signIn } from "@/server/auth/accounts";
import { createDatabase, type Database } from "@/server/db/client";
import { nextPath } from "@/server/auth/next-path";

let db: Database;
beforeAll(async () => {
  db = await createDatabase({});
});
const status = (code: number) => expect.objectContaining({ status: code });

describe("accounts", () => {
  it("lets a new person sign up and sign in, ignoring username case", async () => {
    const created = await createAccount(db, { name: "Maya", username: "Maya", password: "correct horse" });
    expect(await signIn(db, "maya", "correct horse")).toEqual(created);
    expect(await signIn(db, "maya@example.com", "correct horse")).toEqual(created);
    expect(Object.keys(created).sort()).toEqual(["color", "id", "name", "username"]);
    expect((await db.domain.User.findById(created.id).lean())?.accountRole).toBe("viewer");
  });

  it("stores a salted hash, never the password", async () => {
    await createAccount(db, { name: "A", username: "a", password: "same password" });
    await createAccount(db, { name: "B", username: "b", password: "same password" });
    const rows = await db.domain.User.find({ username: { $in: ["a", "b"] } }).lean();
    expect(rows[0].passwordHash).not.toContain("same password");
    expect(rows[0].passwordHash).not.toBe(rows[1].passwordHash);
  });

  it("refuses a second account for the same username", async () => {
    await createAccount(db, { name: "C", username: "c", password: "password one" });
    await expect(createAccount(db, { name: "C2", username: "C", password: "password two" })).rejects.toEqual(status(409));
  });

  it("lets only an admin change a role and applies the database value", async () => {
    await expect(changeAccountRole(db, "bob", "david", "editor")).rejects.toEqual(status(403));
    await expect(changeAccountRole(db, "alice", "david", "editor")).resolves.toMatchObject({ accountRole: "editor" });
    expect((await db.domain.User.findById("david").lean())?.accountRole).toBe("editor");
  });

  it("gives the same answer for a wrong password and an unknown username", async () => {
    await createAccount(db, { name: "D", username: "d", password: "right password" });
    const failures = await Promise.all(
      ["d", "nobody"].map((username) => signIn(db, username, "wrong").catch((e) => [e.status, e.message])),
    );
    expect(failures[0]).toEqual(failures[1]);
  });

  it("pauses sign-in after repeated failures", async () => {
    await createAccount(db, { name: "E", username: "e", password: "right password" });
    for (let i = 0; i < 10; i++) await signIn(db, "e", "wrong").catch(() => {});
    await expect(signIn(db, "e", "right password")).rejects.toEqual(status(429));
  });

  it("only returns to document links after sign-in", () => {
    const id = "/documents/3f0c1c1e-0000-4000-8000-000000000000";
    expect(nextPath(id)).toBe(id);
    for (const bad of ["https://evil.example", "//evil.example", "/documents/../x", undefined]) expect(nextPath(bad)).toBe("/documents");
  });
});
