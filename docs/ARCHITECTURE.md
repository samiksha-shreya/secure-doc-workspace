# Architecture note

One Next.js app and one Postgres database.

```mermaid
flowchart LR
  Browser["Browser<br/>React + Tiptap editor"] -->|"JSON over HTTPS"| App["Next.js on Vercel<br/>pages + API routes"]
  App -->|SQL| DB[("Postgres<br/>(Neon)")]
```

There is no queue, cache, file store or WebSocket server. Nothing here needs one yet.

## Where things are

API routes are thin: they check the input and call a service. Each service function takes the database and the user's ID, and checks access before doing anything.

| File | Job |
| --- | --- |
| `src/lib/editor/document-schema.ts` | What a document may contain. The editor, server validation, import and export all use it. |
| `src/server/documents/documents.ts` | Documents, sharing, saving, history, presence and the access check |
| `src/server/documents/files.ts`, `comments.ts` | Images and attachments, and comment threads |
| `src/server/demo/` | The demo workspace and its documents |
| `src/server/auth/` | Accounts, passwords and sessions |
| `src/server/conversion/convert.ts` | Word, Markdown and text import, and Markdown export |
| `src/server/db/migrations.ts` | Tables, as a list of migrations that run once in order |
| `src/components/editor/` | The editor screen. `use-document-sync.ts` handles saving and updates. |

## Saving without losing anyone's work

```mermaid
sequenceDiagram
  participant A as Alice
  participant S as Server
  participant B as Ben
  A->>S: save (based on v4)
  S-->>A: OK, now v5
  B->>S: save (based on v4)
  S-->>B: Conflict: Alice saved first
  Note over B: Ben keeps his version or Alice's.<br/>The other one goes to history.
```

Each open page also checks in every 4 seconds. That one request brings back other people's edits, comments, attachments, role changes and who is here.

## Data

| Table | Holds |
| --- | --- |
| `users` | Name, username, password hash (scrypt), failed sign-ins |
| `documents` | Owner, title, content (JSON), version number |
| `document_shares` | Who can view or edit. The owner is never in this table. |
| `document_versions` | Earlier versions |
| `document_files` | Images and attachments |
| `comments` | Threads and replies |
| `presence` | Who has a document open |

## Decisions and why

**Store the editor's JSON, not HTML.** Every save is checked against the document schema, so formatting comes back exactly as saved and unsafe content is refused. This includes the values that end up in links and styles.

**Version-checked saves, not live co-editing.** Merging simultaneous typing needs a conflict-free data type (Yjs) and a WebSocket service, which Vercel functions don't host. Version checks plus a clear choice never lose work, are simple to test, and need no extra service. The cost is that two people typing at once get a question instead of a merge.

**Files live in Postgres.** They follow the document's access rules, and are deleted and backed up with it. It also means one less service. This is fine at 50 MB per document. With heavy use I'd move the bytes to object storage, which changes one file.

**Comments are rows, and the text carries only an ID.** The highlight moves with the text as people edit, and a reply doesn't count as an edit to the document.

**No access looks like no document.** Someone without access gets the same "not found" as for a missing document. Roles are checked on the server for every request.

**A private demo per visitor.** Opening the demo creates a temporary account with its own documents, so one visitor's edits never greet the next. Old demos are deleted when a new one starts, which avoids a scheduled job.

**Passwords without an auth service.** Sign-in is a small amount of code on Node's built-in scrypt and a signed, http-only cookie. There are no email addresses: checking them needs a mail provider, and nothing else in the app uses them. The cost is that a forgotten password can't be reset.

**A real database in tests.** Without `DATABASE_URL`, the app uses PGlite, which is Postgres in WebAssembly. Local runs, tests and production use the same SQL, and nobody has to install a database.

## Left out on purpose

- Merging simultaneous typing, and live cursors
- Suggestion mode, page headers and footers, and offline editing
- Invitations, public links and password reset
- Rate limits, pagination of the documents list, and a check on how large a `.docx` becomes once unzipped

## Next

1. Simultaneous editing with Yjs and a hosted WebSocket provider
2. Optional email addresses, for password reset and invitations
3. Rate limits, pagination and the `.docx` size check
