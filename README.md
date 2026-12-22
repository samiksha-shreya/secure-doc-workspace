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
| `npm run e2e` | Run Playwright browser tests (`npx playwright install chromium` required once) |

## Core Capabilities

- **Documents & File Uploads:** Upload `.pdf`, `.csv`, and `.txt` files up to **5 MB** stored on local disk (`FILE_STORAGE_DIR`), plus rich-text collaborative documents. Searchable by filename/title and filterable by ownership, trash, and file type (`PDF`, `CSV`, `TXT`, `Rich doc`).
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
