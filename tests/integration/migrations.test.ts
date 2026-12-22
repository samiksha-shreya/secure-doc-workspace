import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import type { Queryable } from "@/server/db/client";
import { MIGRATIONS } from "@/server/db/migrations";

it("turns existing emails into unique usernames", async () => {
  const pg = new PGlite();
  const db: Queryable = { query: async <T>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows };
  for (const migration of MIGRATIONS.slice(0, 4)) await migration(db);
  for (const [id, email] of [["x1", "alice@other.com"], ["x2", "jo+tag@a.com"], ["x3", "jotag@b.com"]]) {
    await db.query("INSERT INTO users (id, name, email, color, password_hash) VALUES ($1, 'n', $2, '#000', 'x')", [id, email]);
  }
  await MIGRATIONS[4](db);
  const users = await db.query<{ id: string; username: string }>("SELECT id, username FROM users");
  expect(Object.fromEntries(users.map((user) => [user.id, user.username]))).toEqual({
    alice: "alice", ben: "ben", priya: "priya", sam: "sam", x1: "alice-2", x2: "jotag", x3: "jotag-2",
  });
});
