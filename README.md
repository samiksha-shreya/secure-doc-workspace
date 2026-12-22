# Secure Document Workspace

A full-stack TypeScript and MongoDB document workspace with server-enforced role-based access control, local disk file storage (PDF, CSV, TXT up to 5 MB), atomic file versioning, soft-delete trash with 7-day auto-purge, group sharing, temporary view-only links, and a rich-text collaborative editor.

## Seeded Demo Credentials

All seeded accounts share the password `datastride-demo-2026`:

| Username | Name | Role | Intent |
| --- | --- | --- | --- |
| `alice` | Alice | Admin | Full oversight of all documents, users, and groups |
| `bob` | Bob | Editor | Can upload, edit, and manage own documents; share view-only |
| `charlie` | Charlie | Editor | Same as Bob; used to test isolation between editors |
| `david` | David | Viewer | Read-only access to documents shared directly or via groups |

New accounts created through `/signup` always start as **Viewer** (`accountRole: "viewer"`). Only an Admin can upgrade or change a user's role from `/admin` (or `PATCH /api/accounts/:id`).

## Run Locally

Requires **Node.js 20.9+** and npm.

1. Copy the environment template (contains no secrets):
   ```bash
   cp .env.example .env
   ```
   - To use a local or external MongoDB instance, set `MONGODB_URI` (e.g. `mongodb://127.0.0.1:27017`) and `MONGODB_DB`.
   - If `MONGODB_URI` is unset in development or test mode, the app starts an ephemeral `mongodb-memory-server` instance automatically.
2. Install dependencies and start the app:
   ```bash
   npm install
   npm run dev
   ```
3. Open [http://localhost:3000](http://localhost:3000). Seeded accounts and sample documents are created automatically on first database connection (`src/server/db/seed.ts`).

### Available Scripts

| Command | Purpose |
| --- | --- |
| `npm test` | Run all unit and integration tests (including the full role × action authorization matrix, guessed IDs, trash/restore/7-day purge, temporary links, group removal, mid-session role changes, and concurrent version uploads) |
| `npm run typecheck` | Run Next.js typegen and TypeScript compiler (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across the repository |
| `npm run build` | Build the production Next.js bundle |
| `npm start` | Start the production server (`next start -p ${PORT:-3000}`) |
| `npm run seed` | Idempotently seed Alice, Bob, Charlie, and David (safe against production) |
| `npm run e2e` | Run Playwright browser tests (`npx playwright install chromium` required once) |

## Live demo

To deploy a live instance on **Railway** backed by **MongoDB Atlas (M0)** and a persistent disk volume:

1. **Create a MongoDB Atlas M0 cluster** (free tier), create a database user, allow network access (`0.0.0.0/0` or Railway outbound IPs), and copy the connection string (`MONGODB_URI`).
2. **Create a Railway service from the GitHub repo** (`samiksha-shreya/secure-doc-workspace`).
3. **Mount a Railway Volume** at `/data` on the service so uploaded file versions persist across redeploys and restarts.
4. **Set every environment variable from `.env.example`** in Railway's Variables tab:
   - `MONGODB_URI`: your MongoDB Atlas M0 connection string
   - `MONGODB_DB`: `secure-doc-workspace`
   - `SESSION_SECRET`: a long random secret string (32+ bytes)
   - `UPLOAD_DIR`: `/data/uploads`
5. **Build and start commands:** Railway builds with `npm run build` and starts the server with `npm start` (`next start -p ${PORT:-3000}`), automatically binding to Railway's `$PORT`.
6. **Seed demo accounts (idempotent):** Run `npm run seed` (for example via `railway run npm run seed` or on first app boot). It checks each account (`alice`, `bob`, `charlie`, `david`) individually and inserts only missing accounts, so it is safe to run repeatedly against production without overwriting existing users or documents.
7. **7-day trash auto-purge:** `purgeExpiredTrashedDocuments()` runs automatically **on request** whenever documents are listed (`listDocuments()`), removing expired trashed items (`purgeAfter <= now`), their version/share/link records, and their disk files under `UPLOAD_DIR` with no separate Railway cron job required.

## Core Capabilities

- **Documents & File Uploads:** Upload `.pdf`, `.csv`, and `.txt` files up to **5 MB** stored on local disk (`UPLOAD_DIR`, default `.data/uploads`), plus rich-text collaborative documents. Searchable by filename/title and filterable by ownership, trash, and file type (`PDF`, `CSV`, `TXT`, `Rich doc`).
- **Atomic File Versioning:** Upload new versions of a file document with uploader, timestamp, and size history, and download any previous version. Version numbers use a unique compound index `(documentId, number)` with conflict-retry and disk cleanup on failure so concurrent uploads both land without orphan files.
- **Sharing & Groups:** Direct sharing (`Can view` / `Can edit`) and Admin-managed groups (`/admin`). Direct and group grants combine (most generous wins), capped by the user's account role. Removing someone from a group revokes access immediately.
- **Soft Delete & Trash:** Deleting moves documents to Trash (`deletedAt`, `deletedBy`, `purgeAfter = +7 days`). Collaborators with prior access see only the name, who deleted it, and when; owners and admins can view content, restore (preserving versions and shares), or purge permanently. Expired trash is auto-purged after 7 days, deleting database records and disk files.
- **Temporary View-Only Links:** Owners and admins can create expiring view-only links (`15m`, `1h`, `24h`). Tokens are stored as SHA-256 hashes, active links can be listed and revoked early, and the public viewer (`/share/:token`) polls and displays `"Link expired"` immediately upon expiry or revocation.

## Assumptions

Where the specification left behavior open, the following deliberate choices were made and documented:

1. **Viewer-only Sign-up:** Registration (`/signup`) was kept available for testing new accounts, but every new account is forced server-side to `viewer`. Only an Admin can change roles.
2. **Temporary Link "View-Only" Enforcement:** The server enforces strict read-only scope for temporary links (no edit, upload, share, list, or workspace navigation APIs accept a share token; file bytes are served with `Content-Disposition: inline` and a sandboxed CSP header, with no download button in the share viewer). Browser-level actions such as screenshots, printing, or "Save Page As" once content is rendered in a visitor's browser cannot be technically prevented without DRM and are explicitly accepted.
3. **File Validation:** `.pdf`, `.csv`, and `.txt` up to 5 MB are allowed. Empty files and known executable/archive magic headers (`MZ`, `ELF`, `PK`) renamed to `.pdf`/`.txt`/`.csv` are rejected with HTTP `415`. `.txt` and `.csv` are validated as UTF-8 without NUL bytes; `.pdf` does not strictly require `%PDF-` magic bytes so minimal test payloads work while executables are still blocked.
4. **Editor Sharing Limits:** Admins can grant `Can view` or `Can edit`; Editor-role owners can share their own documents only with `Can view` (`viewer`). Viewers can never be granted edit access (`400` on share and runtime cap in `can()`).
5. **Trash Visibility & Share Links:** While a document is in Trash, temporary share links return `410 Link expired` until the document is restored. Auto-purge runs deterministically on document listing/cleanup calls when `purgeAfter <= now` rather than requiring a separate cron daemon.

## Documentation

- [Architecture Design](docs/ARCHITECTURE.md)
- [Threat Model](docs/THREAT_MODEL.md)
- [Decision Notes](docs/DECISION_NOTES.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
