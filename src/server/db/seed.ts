import { randomUUID } from "node:crypto";
import { markdownToDocument } from "@/server/conversion/convert";
import { hashPassword } from "@/server/auth/passwords";
import type { Database } from "./client";

export const TEST_PASSWORD = "datastride-demo-2026";
export const TEST_USERS = [
  { id: "alice", name: "Alice", username: "alice", color: "#9f3a1d", accountRole: "admin" },
  { id: "bob", name: "Bob", username: "bob", color: "#1f5f8b", accountRole: "editor" },
  { id: "charlie", name: "Charlie", username: "charlie", color: "#5b4a9c", accountRole: "editor" },
  { id: "david", name: "David", username: "david", color: "#2f6b4a", accountRole: "viewer" },
] as const;

const docs = [
  { owner: "alice", title: "Q1 launch plan", shares: [["bob", "editor"], ["david", "viewer"]], body: "# Q1 launch plan\n\nWe ship the self-serve trial on **February 10**. This page is the source of truth for scope and owners.\n\n## What has to be true\n\n1. A new team can go from sign-up to first shared document in under five minutes\n2. Billing handles upgrades *without* a support ticket\n3. Every screen works on a phone\n\n## Open questions\n\n- Do trial workspaces expire, or just go read-only?\n- Who signs off on the pricing page copy?\n\n> Decision from Monday: no annual plans at launch. We revisit after 60 days of data." },
  { owner: "bob", title: "Import service notes", shares: [["alice", "viewer"]], body: "# Import service notes\n\nFiles are converted once, on upload. After that the document has no link to the original file.\n\n## Known limits\n\n- Files can be up to 2 MB\n- Page headers, footers and footnotes are dropped\n\nRun the fixtures with `npm test` before changing the converter." },
  { owner: "david", title: "Interview notes: onboarding", shares: [], body: "# Interview notes: onboarding\n\nFive conversations, all with team leads.\n\n- Four of five pasted from Google Docs first. **Paste has to keep formatting.**\n- Nobody looked for a template gallery\n- Two people asked who could see a document *before* they typed anything" },
];

/** Idempotently ensures Alice, Bob, Charlie, and David exist without modifying existing accounts or production data. */
export async function seedUsers(db: Database) {
  let passwordHash: string | null = null;
  for (const user of TEST_USERS) {
    const existing = await db.domain.User.findOne({
      $or: [{ _id: user.id }, { username: user.username }],
    }).lean();
    if (existing) continue;
    passwordHash ??= await hashPassword(TEST_PASSWORD);
    await db.domain.User.create({
      _id: user.id,
      name: user.name,
      username: user.username,
      color: user.color,
      accountRole: user.accountRole,
      passwordHash,
      failedLogins: 0,
    });
  }
}

export async function seedDocuments(db: Database) {
  await seedUsers(db);
  if (await db.domain.Document.countDocuments()) return;
  for (const doc of docs) {
    const owner = await db.domain.User.findOne({ username: doc.owner }).lean();
    if (!owner) continue;
    const shares = [];
    for (const [username, role] of doc.shares) {
      const target = await db.domain.User.findOne({ username }).lean();
      if (target) shares.push({ userId: target._id, role: role as "viewer" | "editor", createdAt: new Date() });
    }
    await db.domain.Document.create({
      _id: randomUUID(),
      ownerId: owner._id,
      title: doc.title,
      content: markdownToDocument(doc.body),
      version: 1,
      updatedBy: owner._id,
      shares,
    });
  }
}
