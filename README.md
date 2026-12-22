# Inkwell

A collaborative document editor. Write with rich text, add images and files, comment on each other's work, and share with specific people.

**Live app:** https://inkwell-docs-nine.vercel.app

| Light | Dark (follows your system setting) |
| --- | --- |
| ![Editor, light](https://raw.githubusercontent.com/samiksha-shreya/inkwell-assets/main/light/12-comments.png) | ![Editor, dark](https://raw.githubusercontent.com/samiksha-shreya/inkwell-assets/main/dark/12-comments.png) |
| ![Landing page, light](https://raw.githubusercontent.com/samiksha-shreya/inkwell-assets/main/light/00-landing.png) | ![Landing page, dark](https://raw.githubusercontent.com/samiksha-shreya/inkwell-assets/main/dark/00-landing.png) |

## Try it

**Quickest:** choose **Open the demo** on the [landing page](https://inkwell-docs-nine.vercel.app). It opens a private workspace with five documents, with no account needed, and is deleted after a day.

To see sharing from both sides, create your own account or use these test accounts. The password for all four is `inkwell-review`.

| Account | Starts with |
| --- | --- |
| alice | Owns "Q1 launch plan", shared with Ben (can edit) and Priya (can view) |
| ben | Owns "Import service notes", shared with Alice (can view) |
| priya | Has a private document, and can view Alice's |
| sam | Nothing. Useful for testing "no access" |

1. Sign in as **Alice**. Open *Q1 launch plan* and edit it. It saves as you type.
2. Open a **private window**, sign in as **Ben**, and open the same document from **Shared with me**. Edits and comments show up in the other window within about 4 seconds.
3. Select some text as Alice and choose **Comment**. Reply as Ben, then resolve it.
4. Type in both windows at the same moment. One person gets a choice: **Keep my version** or **Use their version**. The other version goes to **History**.
5. As Alice, click **Share** and add `sam`, or an account you created.
6. Import a file from the documents page, or drop it anywhere on that page. [`tests/fixtures/`](tests/fixtures) has some to try.

## What works

- **Accounts:** sign up, sign in and sign out with a username and password. Accounts lock for 5 minutes after 10 wrong passwords.
- **Documents:** create, rename, edit, autosave, delete (owner only), search, and filter by *Owned by me* and *Shared with me*.
- **Formatting:** headings, bold, italic, underline, strikethrough, font, size, text colour, highlight, alignment, links, bulleted and numbered lists, checklists, tables, quotes, code and dividers.
- **Images and attachments:** insert, paste or drop images into the text and resize them. Attach any type of file to a document, up to 4 MB each and 50 MB per document.
- **File import:** `.txt`, `.md` and `.docx`, up to 2 MB. A file can become a new document or go in at the cursor of an open one. Tables and Word images are kept.
- **Comments:** comment on selected text, reply, resolve and reopen.
- **Sharing:** the owner grants *Can edit* or *Can view* by username, changes roles and removes people. Viewers can read the text and comments but change nothing.
- **Working together:** see who else is here, and get their edits without reloading. A save never silently overwrites someone else's work.
- **Version history:** look at earlier versions and restore one. Restoring can be undone.
- **Export:** Markdown, or PDF through the print dialog.
- **Light and dark themes**, and a layout that works on a phone.

## Limits

- Two people can't type in the same document at the same moment and have both edits merge. The second to save is asked which version to keep.
- You can share only with people who have an account. There are no invitations, and a forgotten password can't be reset, because Inkwell doesn't ask for an email address.
- Markdown export leaves out colours, fonts, alignment and comments, because Markdown has no way to write them. Image links in an export work only for people with access to the document.

## How the code is organised

```
src/
  app/          routes only: pages and thin API handlers
  components/   UI by area: landing, editor, documents, auth, layout, ui
  server/       db, auth, documents, conversion, demo, http
  lib/          code shared by browser and server
tests/
  integration/  services against a real in-memory Postgres
  e2e/          browser tests
  fixtures/     sample files the tests import
docs/           architecture
```

## Run locally

Requires Node 20.9 or newer. **No database setup is needed.**

```bash
npm install
npm run dev          # http://localhost:3000
```

Without `DATABASE_URL`, the app runs [PGlite](https://pglite.dev), which is real Postgres compiled to WebAssembly, and stores data in `.data/`. Delete that folder to start over. To use your own Postgres, set `DATABASE_URL=postgres://...`. Tables and test accounts are created on first start.

| Command | What it does |
| --- | --- |
| `npm test` | Unit and integration tests against an in-memory Postgres: access rules, accounts, save conflicts, history, files, comments, import and export |
| `npx playwright install chromium` | Needed once before the browser tests |
| `npm run e2e` | Browser tests with separate signed-in accounts. Builds and starts the app itself. |
| `npm run typecheck` / `npm run lint` | Static checks |

## Deployment

Vercel (Hobby) with Neon Postgres (free plan). Production needs two settings: `DATABASE_URL` and `SESSION_SECRET` (any long random string).

## More

- [Architecture and trade-offs](docs/ARCHITECTURE.md)
- [Issue log](https://github.com/samiksha-shreya/inkwell/issues?q=is%3Aissue): every bug found, and what was left out on purpose
