# Architecture Design

This document describes the architecture of **Secure Document Workspace**, a TypeScript, Next.js, and MongoDB application with server-side authorization and local-disk file storage.

---

## 1. System Overview and Request Flow

```mermaid
flowchart LR
  Browser["Browser (React UI / Public Share Viewer)"]
  Session["Session Cookie (JWT: userId only)"]
  Route["API Route Wrapper (route / publicRoute)"]
  Policy["Shared Policy Layer (can / assertCan)"]
  Service["Domain Services (documents, file-documents, groups, share-links)"]
  Mongo["MongoDB (Mongoose Models & Indexes)"]
  Disk["Local Disk (.data/uploads/<db>/<docId>/<versionId>-file)"]

  Browser -->|"HTTP + Cookie"| Route
  Session -->|"Verifies signature -> userId"| Route
  Route -->|"Reads live role & group grants"| Policy
  Policy -->|"Query User, Document, Group"| Mongo
  Policy -->|"Allow / 403 / 404"| Route
  Route --> Service
  Service -->|"Atomic metadata & version index"| Mongo
  Service -->|"Temp write + atomic rename / stream"| Disk
```

**Request flow from browser to stored file and back:**
1. The browser issues an HTTP request (e.g., `POST /api/documents/upload` or `GET /api/documents/:id/download`) carrying the HTTP-only signed JWT session cookie (`sdw_session`), which stores only `userId` (`sub`).
2. Every Next.js App Router API handler is wrapped by `route(handler, action, getDocId)` or `publicRoute(handler, action)` in `src/server/http/route.ts`.
3. `route()` validates path parameters, verifies the session cookie via `currentUser()`, and immediately invokes `assertCan(db, user.id, action, docId)` in `src/server/auth/policy.ts`.
4. `can()` loads the user's current `accountRole`, the target `Document` (if applicable), and the user's current `Group` memberships directly from MongoDB. Unauthorized requests return `404` when the document should be invisible or `403` when the user has read access but lacks permission for the action.
5. Domain services execute the operation—for example, `uploadFileVersion` writes bytes atomically to a `.tmp-*` file on local disk, renames it into place, and inserts a `DocumentVersion` record in MongoDB using the unique index `(documentId, number)`.
6. Downloads stream bytes back from disk with `Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`.

---

## 2. Data Model and Query Scaling

All metadata lives in MongoDB (via Mongoose in `src/server/db/models.ts`), while uploaded PDF, CSV, and TXT version binaries live on the local filesystem (`src/server/storage/disk.ts`). Keeping binary blobs out of MongoDB documents avoids the 16 MB BSON limit and prevents document-list queries from loading file payloads.

| Collection | Key Fields | Purpose & Indexes |
| --- | --- | --- |
| `users` | `_id`, `username`, `passwordHash`, `accountRole` (`admin` \| `editor` \| `viewer`), `failedLogins`, `lockedUntil` | Stores accounts and live roles. Unique index on `username`. |
| `documents` | `_id`, `kind` (`rich` \| `file`), `fileType`, `mimeType`, `filename`, `size`, `currentVersionNumber`, `ownerId`, `title`, `shares[]`, `groupShares[]`, `deletedAt`, `deletedBy`, `purgeAfter` | Stores document metadata, inline share grants, and trash state. Indexes on `ownerId`, `shares.userId + updatedAt`, `groupShares.groupId + updatedAt`, `deletedAt`, `purgeAfter`. |
| `documentversions` | `_id`, `documentId`, `number`, `filename`, `fileType`, `mimeType`, `size`, `storageKey`, `uploadedBy`, `createdAt` | Immutable version history pointing to disk files. **Unique compound index** `{ documentId: 1, number: 1 }`. |
| `groups` | `_id`, `name`, `memberIds[]`, `createdBy`, `createdAt` | Admin-managed user groups. Index on `memberIds` for fast lookup of a user's groups. |
| `sharelinks` | `_id`, `documentId`, `tokenHash`, `createdBy`, `expiresAt`, `revokedAt` | Expiring unauthenticated view-only links. Unique index on `tokenHash`; indexes on `documentId`, `expiresAt`. |
| `documentfiles`, `comments`, `presence` | Embedded editor assets, comment threads, active presence | Supports the rich-text collaborative editor without affecting file-document paths. |

**How document listing stays fast as documents grow:**
`visibleDocumentFilter(db, userId)` runs one indexed lookup on `groups` (`{ memberIds: userId }`) to collect the user's `groupIds`, then builds a single MongoDB `$or` predicate:
`{ $or: [{ ownerId: userId }, { "shares.userId": userId }, { "groupShares.groupId": { $in: groupIds } }] }` combined with `{ deletedAt: null }` (or `{ deletedAt: { $ne: null } }` for Trash). Because compound multikey indexes exist on `ownerId + deletedAt + updatedAt`, `shares.userId + updatedAt`, and `groupShares.groupId + updatedAt`, MongoDB uses index scans rather than full collection scans and avoids loading documents the user cannot see.

---

## 3. Centralized Server-Side Authorization

Every authorization decision flows through `can(db, userId, action, docOrId)` and `assertCan(...)` in `src/server/auth/policy.ts`:

1. **Account-role check:** Reads `User.findById(userId)` fresh from MongoDB.
   - `admin` is allowed across all workspace, user, group, and document actions.
   - `viewer` is denied `documents:create`, `accounts:*`, `groups:*`, and all write/share/delete/link actions.
2. **Grant resolution:** Collects `owner` (if `ownerId === userId`), direct share role (`shares`), and all matching group share roles (`groupShares` intersected with `Group.find({ memberIds: userId })`). `highestRole()` selects the most generous grant (`owner > editor > viewer`).
3. **Invisibility (404 vs 403):** If a non-admin has no grant at all, `can()` returns `{ allowed: false, hidden: true }` and `assertCan()` throws `404 Not Found` so guessed identifiers reveal nothing about document existence.
4. **Role capping:** If `accountRole === "viewer"`, the effective document role is capped at `"viewer"` regardless of direct or group grants (even if the user previously owned the document before being demoted). If `accountRole === "editor"`, `documents:share-edit` is still denied so editors can only grant view-only access.
5. **Preventing forgotten checks:** Every route handler in `src/app/api/**` is constructed with `route(handler, action, getDocId)` or `publicRoute(handler, action)`, making `action` a required policy gate at the HTTP boundary. Domain services also call `assertCan()` directly so internal callers and tests enforce the exact same policy.

---

## 4. Full Lifecycle of a Temporary View-Only Link

1. **Creation:** Only an Admin or non-viewer Owner passes `documents:links`. `createShareLink()` generates 32 cryptographically random bytes (`base64url`), stores only its SHA-256 `tokenHash` in `sharelinks` with `expiresAt = now + duration` (15 min, 1 hr, or 24 hr), and returns the plaintext URL (`/share/<token>`) once.
2. **Use:** Unauthenticated recipients open `/share/<token>` or `/api/share/<token>`. `resolvePublicShareLink()` hashes the token, verifies `revokedAt == null`, `expiresAt > now`, and `doc.deletedAt == null`, and returns only that single document's view-only representation. No collaborator lists, comments, other documents, or write endpoints accept share tokens.
3. **Expiry & Early Revocation:** `PublicShareViewer` polls `/api/share/<token>` every 3 seconds and sets a client timer for `expiresAt`. If the link expires or is revoked via `DELETE /api/documents/:id/links/:linkId`, the server returns `410 Link expired` and the open browser clears document state and shows `"Link expired"`.
4. **Accepted Trade-offs:** Once bytes are rendered in a visitor's browser, screenshots, printing, or browser "Save As" cannot be prevented without DRM. We enforce strict server-side read-only isolation and inline sandboxed rendering, and accept browser-side copying as inherent to web viewing.

---

## 5. Full Lifecycle of a Deleted Document

1. **Soft Delete:** Calling `DELETE /api/documents/:id` (`documents:delete`) sets `deletedAt = now`, `deletedBy = userId`, and `purgeAfter = now + 7 days` on the `Document`. No files, versions, or shares are removed yet.
2. **While in Trash:**
   - The document disappears from normal `All / Owned / Shared` lists and searches.
   - Collaborators with direct or group access see only the document name, `deletedByName`, and `deletedAt` in Trash (`preview` and `excerpt` are stripped); opening or downloading returns `404`.
   - Owners (non-viewers) and Admins can still view the trashed content, restore it, or purge it permanently.
   - Active temporary share links immediately fail with `410 Link expired` while the document is trashed.
3. **Restore:** `POST /api/documents/:id/restore` (`documents:restore`) unsets `deletedAt`, `deletedBy`, and `purgeAfter`. All `DocumentVersion` records, disk files, direct `shares`, and `groupShares` remain intact and immediately become active again.
4. **Purge (Manual or 7-Day Auto-Purge):** `purgeExpiredTrashedDocuments()` runs on document list operations (and can be called by a scheduled job) for `purgeAfter <= now`, and owners/admins can trigger immediate purge via `DELETE /api/documents/:id/purge`. Purging removes the disk directory `.data/uploads/<db>/<docId>` and deletes `Document`, `Version`, `File`, `Comment`, `Presence`, and `ShareLink` records.

---

## 6. Immediate Role and Group Changes for Signed-In Users

The HTTP-only session cookie (`sdw_session`) contains **only** the signed `userId` (`sub`) and expiration—never roles, permissions, or group lists. On every request, `currentUser()` and `can()` query MongoDB for the user's current `accountRole` and `Group.find({ memberIds: userId })`. Consequently:
- Promoting or demoting a user in `/admin` (`PATCH /api/accounts/:id`) changes their effective permissions on their very next API call or page load with zero cookie invalidation or re-login required.
- Adding or removing a user from a group (`POST/DELETE /api/groups/:groupId/members`) immediately adds or revokes group-derived document visibility and edit rights on the very next request.

---

## 7. Partial Failures and Concurrent Operations

- **Disk Write Before DB Insert:** `uploadFileDocument` and `uploadFileVersion` first write bytes to `.tmp-<uuid>` inside the document's folder and `rename()` atomically into `<versionId>-<safeName>`. If MongoDB insertion fails, the `catch` block deletes the disk file (`deleteDiskFile`), preventing orphaned files.
- **Concurrent Version Uploads:** Two simultaneous `uploadFileVersion` calls both write their distinct `<versionId>-<name>` files to disk, then enter a bounded retry loop reading the highest `number` and attempting `Version.create({ documentId, number: latest + 1, ... })`. The unique index `{ documentId: 1, number: 1 }` guarantees only one claims number `N`; the second receives MongoDB error `11000`, retries, reads `N`, and claims `N + 1`. The parent document's `currentVersionNumber` is updated conditionally (`$lt: createdNumber`) so out-of-order completion never regresses metadata.
- **Permanent Delete Cleanup:** Deleting the disk folder before/alongside MongoDB collections ensures failed deletes can be retried idempotently without leaving sensitive files behind on disk.

---

## 8. Production Deployment on AWS

In a production AWS environment:
- **Compute:** Containerized Next.js app running on **ECS Fargate** behind an **Application Load Balancer (ALB)** with HTTPS termination via ACM.
- **Database:** **MongoDB Atlas** (dedicated cluster with VPC peering/PrivateLink) or **Amazon DocumentDB** inside private subnets.
- **File Storage & Private Downloads:** **Amazon S3** bucket with Block Public Access enabled and KMS server-side encryption. Downloads either stream through the authorized Next.js route or issue short-lived (e.g. 60-second) S3 presigned URLs **only after** `assertCan()` succeeds, with `ResponseContentDisposition=attachment`.
- **Secrets & Lifecycle:** `MONGODB_URI`, `SESSION_SECRET`, and AWS credentials stored in **AWS Secrets Manager** and injected via IAM task roles (never in images or `.env` files). An **EventBridge Scheduler + Lambda/Fargate task** runs hourly to execute `purgeExpiredTrashedDocuments()` and delete expired S3 objects.

---

## 9. Multi-Instance Scaling Behind a Load Balancer

If multiple app replicas run behind a load balancer, three things in the single-node build would break or race:
1. **Local Disk Storage (`.data/uploads`):** Each container has its own ephemeral disk, so a file uploaded to Instance A would return `ENOENT` when downloaded from Instance B. **Fix:** Replace `src/server/storage/disk.ts` with an S3-compatible object store adapter (or shared EFS volume).
2. **In-Memory MongoDB Fallback:** `mongodb-memory-server` is per-process and non-persistent. **Fix:** Require a shared `MONGODB_URI` pointing to a MongoDB replica set in production (already enforced when `NODE_ENV === "production"`).
3. **Concurrent Lazy Purge:** Multiple replicas calling `purgeExpiredTrashedDocuments()` at the same time could attempt to delete the same expired document simultaneously. **Fix:** Move purge to a singleton scheduled job or use a MongoDB atomic claim (`findOneAndUpdate({ purgeAfter: { $lte: now }, purgingAt: null }, { $set: { purgingAt: now } })`) so only one worker purges each document.

*(Note: Authentication already scales horizontally because `sdw_session` is a stateless signed JWT and role/group checks read directly from shared MongoDB.)*

---

## 10. Deliberately Left Out and Next Steps

**Deliberately left out (to protect core authorization correctness within the 2.5-hour window):**
- Admin audit log viewer UI (`ActionLog` collection)
- Separate CSV metadata inspection microservice
- Independent background cron daemon for 7-day trash purge (handled lazily on request + via callable service function)
- Full Playwright E2E specs for the newly added Admin/Trash/Temporary-Link screens (verified via Vitest integration tests instead)

**What to build next (with 2–4 more hours):**
1. Append-only `AuditLog` collection capturing uploads, downloads, shares, role changes, link creations/revocations, and purges with an Admin-only filterable view.
2. S3-compatible storage backend (e.g., MinIO in Docker Compose) via a `StorageBackend` interface so local and AWS deployments use identical code paths.
3. Expanded Playwright E2E suite covering live temporary-link expiry, group removal, and Trash restore in a real browser.
