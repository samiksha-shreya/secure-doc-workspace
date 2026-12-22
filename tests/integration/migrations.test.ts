import { expect, it } from "vitest";
import { createDatabase } from "@/server/db/client";

it("connects to MongoDB, seeds the workspace and creates unique indexes", async () => {
  const db = await createDatabase();
  const users = await db.domain.User.find().sort({ username: 1 }).lean();
  expect(users.map((user) => user.username)).toEqual(["alice", "bob", "charlie", "david"]);
  expect(Object.fromEntries(users.map((user) => [user.username, user.accountRole]))).toEqual({ alice: "admin", bob: "editor", charlie: "editor", david: "viewer" });
  const indexes = await db.domain.User.collection.indexes();
  expect(indexes.some((index) => index.unique && index.key?.username === 1)).toBe(true);
  expect(await db.domain.Document.countDocuments()).toBeGreaterThan(0);
});
