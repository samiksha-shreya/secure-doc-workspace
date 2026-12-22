import { expect, it } from "vitest";
import { createAccount } from "@/server/auth/accounts";
import { createDatabase } from "@/server/db/client";
import { seedUsers } from "@/server/db/seed";

it("connects to MongoDB, seeds the workspace and creates unique indexes", async () => {
  const db = await createDatabase();
  const users = await db.domain.User.find().sort({ username: 1 }).lean();
  expect(users.map((user) => user.username)).toEqual(["alice", "bob", "charlie", "david"]);
  expect(Object.fromEntries(users.map((user) => [user.username, user.accountRole]))).toEqual({ alice: "admin", bob: "editor", charlie: "editor", david: "viewer" });
  const indexes = await db.domain.User.collection.indexes();
  expect(indexes.some((index) => index.unique && index.key?.username === 1)).toBe(true);
  expect(await db.domain.Document.countDocuments()).toBeGreaterThan(0);
});

it("idempotently seeds missing demo accounts without disturbing existing users", async () => {
  const db = await createDatabase();
  const custom = await createAccount(db, { name: "Grace", username: "grace_prod", password: "password-123" });
  await db.domain.User.deleteOne({ _id: "bob" });

  await seedUsers(db);

  const bob = await db.domain.User.findById("bob").lean();
  const grace = await db.domain.User.findById(custom.id).lean();
  expect(bob).toMatchObject({ username: "bob", accountRole: "editor" });
  expect(grace).toMatchObject({ username: "grace_prod", accountRole: "viewer" });
});
