import { markdownToDocument } from "@/server/conversion/convert";
import type { Queryable } from "./client";
import { hashPassword } from "@/server/auth/passwords";

/** Shared, documented accounts so anyone can try sharing without registering twice. */
const TEST_PASSWORD = "inkwell-review";

const TEST_USERS = [
  { id: "alice", name: "Alice Chen", email: "alice@inkwell.test", color: "#9f3a1d" },
  { id: "ben", name: "Ben Ortiz", email: "ben@inkwell.test", color: "#1f5f8b" },
  { id: "priya", name: "Priya Nair", email: "priya@inkwell.test", color: "#5b4a9c" },
  { id: "sam", name: "Sam Okafor", email: "sam@inkwell.test", color: "#2f6b4a" },
];

const SEED_DOCUMENTS = [
  {
    owner: "alice",
    title: "Q1 launch plan",
    shares: [["ben", "editor"], ["priya", "viewer"]],
    body: `# Q1 launch plan

We ship the self-serve trial on **February 10**. This page is the source of truth for scope and owners.

## What has to be true

1. A new team can go from sign-up to first shared document in under five minutes
2. Billing handles upgrades *without* a support ticket
3. Every screen works on a phone

## Open questions

- Do trial workspaces expire, or just go read-only?
- Who signs off on the pricing page copy?

> Decision from Monday: no annual plans at launch. We revisit after 60 days of data.`,
  },
  {
    owner: "ben",
    title: "Import service notes",
    shares: [["alice", "viewer"]],
    body: `# Import service notes

Files are converted once, on upload. After that the document has no link to the original file.

## Known limits

- Files can be up to 2 MB
- Page headers, footers and footnotes are dropped

Run the fixtures with \`npm test\` before changing the converter.`,
  },
  {
    owner: "priya",
    title: "Interview notes: onboarding",
    shares: [],
    body: `# Interview notes: onboarding

Five conversations, all with team leads.

- Four of five pasted from Google Docs first. **Paste has to keep formatting.**
- Nobody looked for a template gallery
- Two people asked who could see a document *before* they typed anything`,
  },
];

export async function seedDocuments(tx: Queryable) {
  for (const user of TEST_USERS) {
    await tx.query("INSERT INTO users (id, name, email, title, color) VALUES ($1, $2, $3, $4, $5)", [
      user.id, user.name, user.email, "", user.color,
    ]);
  }
  for (const document of SEED_DOCUMENTS) {
    const [{ id }] = await tx.query<{ id: string }>(
      "INSERT INTO documents (owner_id, title, content, updated_by) VALUES ($1, $2, $3::jsonb, $1) RETURNING id",
      [document.owner, document.title, JSON.stringify(markdownToDocument(document.body))],
    );
    for (const [userId, role] of document.shares) {
      await tx.query("INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, $3)", [id, userId, role]);
    }
  }
}

export async function setTestAccountPasswords(tx: Queryable) {
  for (const user of TEST_USERS) {
    await tx.query("UPDATE users SET password_hash = $2 WHERE id = $1", [user.id, await hashPassword(TEST_PASSWORD)]);
  }
}
