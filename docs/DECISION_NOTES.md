# Decision Notes

## Reused vs. Built for This Assessment

This repository started from an earlier collaborative rich-text editor project I had built (`samiksha-shreya/...`, copied cleanly without old git history) and was substantially re-engineered for the Datastride Secure Document Workspace brief.

- **Reused as a foundation:** Next.js App Router layout, responsive styling/theme, scrypt password hashing + account lockout (`src/server/auth/passwords.ts`), JWT HTTP-only session cookies (`src/server/auth/session.ts`), TipTap rich-text editor and sanitization (`src/components/editor/`, `src/lib/editor/`), and UI primitives (`Modal`, `Toast`, `Avatar`).
- **Migrated & Built New for This Brief:**
  - **Persistence Migration:** Replaced Postgres/PGlite and raw SQL queries across all models and services with MongoDB + Mongoose (`src/server/db/models.ts`, `src/server/db/client.ts`).
  - **Centralized Authorization (`src/server/auth/policy.ts`):** Built `can()` and `assertCan()` from scratch, wired into every route (`route()` / `publicRoute()`) and domain service, reading live DB roles and group memberships on every request.
  - **Seeded Roles & Viewer-Only Signup:** Replaced prior demo identities with Alice (Admin), Bob & Charlie (Editors), and David (Viewer), restricted `/signup` to `viewer`, and added `/admin` role & group management.
  - **PDF/CSV/TXT Local Disk Storage & Atomic Versioning (`src/server/storage/disk.ts`, `src/server/documents/file-documents.ts`):** Built 5 MB file upload/download, searchable/type-filtered document lists, inline file viewer, and concurrent-safe version numbering with `(documentId, number)` unique index retries and disk cleanup.
  - **Soft Delete Trash & 7-Day Auto-Purge:** Implemented soft delete, collaborator trash metadata visibility, restore preserving versions and shares, and permanent purge deleting disk folders.
  - **Temporary View-Only Links (`src/server/documents/share-links.ts`, `src/app/share/[token]/page.tsx`):** Built SHA-256 hashed expiring tokens, early revocation, and polling viewer showing `"Link expired"`.

## AI-Generated Code Caught, Corrected, or Rejected

1. **Broken `requireRole` Action Mapping:** An early AI-edited draft mapped `requireRole(db, docId, userId, allowed)` using `allowed.includes("editor") ? "documents:edit" : ...`. Because the read-access array `["owner", "editor", "viewer"]` contains `"editor"`, every read/download/comment-list call checked `"documents:edit"` and wrongly rejected Viewers with `403`. Caught by running tests and fixed by checking `"viewer"` first (`allowed.includes("viewer") ? "documents:read" : ...`) and migrating services to call `assertCan()` with explicit action names.
2. **Async Index Race on Concurrent Version Uploads:** Mongoose builds indexes in the background after `createConnection()` unless `await model.init()` is run. Without awaiting `init()` in `createDatabase()`, concurrent uploads right after DB startup could bypass the `(documentId, number)` unique index. Fixed by awaiting `Promise.all(Object.values(db.domain).map((m) => m.init()))` during DB initialization.
3. **UUID-Only Route Param Guard Blocking Share Tokens:** `src/server/http/route.ts` initially validated route params against UUIDs, which would reject `base64url` share tokens (which contain `_` and `-` and are 43 chars long) with `404`. Updated the param guard to allow `[a-z0-9_-]+`.
4. **Demo Users Defaulting to `viewer`:** After adding `accountRole: { default: "viewer" }` to the User schema, demo workspace users (`createDemo`) were created without specifying `accountRole`, which would have broken demo editing. Explicitly assigned `accountRole: "editor"` to ephemeral demo accounts.
5. **Test Date Triggering Real 7-Day Auto-Purge:** An initial trash test hardcoded `deletedAt = 2026-12-01` (21 days before the system clock), causing `listDocuments` to auto-purge the document before verifying collaborator trash visibility. Fixed the test to use current timestamps for active trash checks and explicit `+7 days` boundary checks for auto-purge.

## Verification

- `npm run typecheck` (`next typegen && tsc --noEmit`): 0 errors.
- `npm test` (`vitest run`): **52 passing tests across 9 integration test files**, running against real ephemeral MongoDB (`mongodb-memory-server`) and local disk storage, covering the full role × action matrix, guessed IDs, viewer-only signup, mid-session role changes, group grant merging and immediate removal, trash/restore/7-day purge, temporary link expiry and revocation, and concurrent version uploads.
- `npm run lint` and `npm run build`: verified cleanly before final submission.
