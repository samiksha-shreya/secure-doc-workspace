import type { Queryable } from "./client";
import { seedDocuments, setTestAccountPasswords } from "./seed";

const INITIAL_SCHEMA = [
  `CREATE TABLE users (
    id text PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL UNIQUE,
    title text NOT NULL,
    color text NOT NULL
  )`,
  `CREATE TABLE documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text NOT NULL REFERENCES users(id),
    title text NOT NULL,
    content jsonb NOT NULL,
    version integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by text NOT NULL REFERENCES users(id)
  )`,
  `CREATE INDEX documents_owner_idx ON documents(owner_id)`,
  // The owner lives on documents, so a share row can only ever be a granted role.
  `CREATE TABLE document_shares (
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id),
    role text NOT NULL CHECK (role IN ('viewer', 'editor')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, user_id)
  )`,
  `CREATE INDEX document_shares_user_idx ON document_shares(user_id)`,
  `CREATE TABLE document_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    title text NOT NULL,
    content jsonb NOT NULL,
    author_id text NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX document_versions_doc_idx ON document_versions(document_id, created_at DESC)`,
  `CREATE TABLE presence (
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id),
    last_seen timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, user_id)
  )`,
];

const ACCOUNTS = [
  `ALTER TABLE users ADD COLUMN password_hash text`,
  `ALTER TABLE users ADD COLUMN failed_logins integer NOT NULL DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN locked_until timestamptz`,
  `ALTER TABLE users DROP COLUMN title`,
];

const FILES = [
  `CREATE TABLE document_files (
    id uuid PRIMARY KEY,
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('image', 'attachment')),
    name text NOT NULL,
    type text NOT NULL,
    size integer NOT NULL,
    data bytea NOT NULL,
    added_by text NOT NULL REFERENCES users(id),
    added_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX document_files_doc_idx ON document_files(document_id)`,
];

const COMMENTS = [
  `CREATE TABLE comments (
    id uuid PRIMARY KEY,
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    parent_id uuid REFERENCES comments(id) ON DELETE CASCADE,
    author_id text NOT NULL REFERENCES users(id),
    quote text NOT NULL,
    body text NOT NULL,
    resolved boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX comments_doc_idx ON comments(document_id, created_at)`,
  `CREATE INDEX comments_parent_idx ON comments(parent_id)`,
];

/** People sign in and are shared with by username. Existing accounts keep the part before the @. */
const USERNAMES = [
  `ALTER TABLE users RENAME COLUMN email TO username`,
  `UPDATE users SET username = names.username FROM (
     SELECT id, base || CASE WHEN position > 1 THEN '-' || position ELSE '' END AS username FROM (
       SELECT id, base, row_number() OVER (PARTITION BY base ORDER BY (id = base) DESC, id) AS position FROM (
         SELECT id, left(regexp_replace(lower(split_part(username, '@', 1)), '[^a-z0-9._-]', '', 'g'), 26) AS base FROM users
       ) cleaned
     ) numbered
   ) names WHERE names.id = users.id`,
];

const DEMO_ACCOUNTS = [`ALTER TABLE users ADD COLUMN demo_until timestamptz`];

async function runAll(tx: Queryable, statements: string[]) {
  for (const statement of statements) await tx.query(statement);
}

/** Applied in order, once each. Only ever append to this list. */
export const MIGRATIONS: ((tx: Queryable) => Promise<void>)[] = [
  async (tx) => {
    await runAll(tx, INITIAL_SCHEMA);
    await seedDocuments(tx);
  },
  async (tx) => {
    await runAll(tx, ACCOUNTS);
    await setTestAccountPasswords(tx);
    await tx.query("ALTER TABLE users ALTER COLUMN password_hash SET NOT NULL");
  },
  (tx) => runAll(tx, FILES),
  (tx) => runAll(tx, COMMENTS),
  (tx) => runAll(tx, USERNAMES),
  (tx) => runAll(tx, DEMO_ACCOUNTS),
];
