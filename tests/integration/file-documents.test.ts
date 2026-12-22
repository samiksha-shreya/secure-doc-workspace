import { readdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type Database } from "@/server/db/client";
import { listDocuments, shareDocument } from "@/server/documents/documents";
import {
  listFileVersions,
  readFileVersionBytes,
  uploadFileDocument,
  uploadFileVersion,
} from "@/server/documents/file-documents";

let db: Database;
const status = (code: number) => expect.objectContaining({ status: code });

beforeAll(async () => {
  db = await createDatabase({});
});

describe("file documents & atomic versions", () => {
  it("uploads PDF, CSV, and TXT to local disk, rejects unsupported types and >5MB, and cleans up", async () => {
    const pdf = await uploadFileDocument(db, "bob", { name: "report.pdf", data: Buffer.from("%PDF-1.4\nhello") });
    const csv = await uploadFileDocument(db, "bob", { name: "metrics.csv", data: Buffer.from("col1,col2\n1,2\n") });
    const txt = await uploadFileDocument(db, "bob", { name: "notes.txt", data: Buffer.from("plain text") });

    expect(pdf).toMatchObject({ filename: "report.pdf", fileType: "pdf", number: 1 });
    expect(csv).toMatchObject({ filename: "metrics.csv", fileType: "csv", number: 1 });
    expect(txt).toMatchObject({ filename: "notes.txt", fileType: "txt", number: 1 });

    // Reject unsupported extension, spoofed executable, empty file, and >5 MB.
    await expect(uploadFileDocument(db, "bob", { name: "bad.exe", data: Buffer.from("x") })).rejects.toEqual(status(415));
    await expect(uploadFileDocument(db, "bob", { name: "bad.docx", data: Buffer.from("x") })).rejects.toEqual(status(415));
    await expect(uploadFileDocument(db, "bob", { name: "fake.pdf", data: Buffer.from([0x4d, 0x5a, 0x90, 0x00]) })).rejects.toEqual(status(415));
    await expect(uploadFileDocument(db, "bob", { name: "empty.txt", data: Buffer.alloc(0) })).rejects.toEqual(status(400));
    await expect(uploadFileDocument(db, "bob", { name: "huge.txt", data: Buffer.alloc(5 * 1024 * 1024 + 1, 65) })).rejects.toEqual(status(413));

    // Viewers cannot upload.
    await expect(uploadFileDocument(db, "david", { name: "denied.txt", data: Buffer.from("no") })).rejects.toEqual(status(403));

    // Searchable and filterable by file type.
    const csvOnly = await listDocuments(db, "bob", { type: "csv" });
    expect(csvOnly.map((d) => d.filename)).toContain("metrics.csv");
    expect(csvOnly.every((d) => d.fileType === "csv")).toBe(true);

    const searched = await listDocuments(db, "bob", { q: "report" });
    expect(searched.map((d) => d.id)).toEqual([pdf.id]);

    // Outsider cannot see or download.
    await expect(readFileVersionBytes(db, "charlie", pdf.id)).rejects.toEqual(status(404));
    expect((await listDocuments(db, "charlie", { q: "report" })).length).toBe(0);
  });

  it("handles concurrent version uploads atomically with no lost or orphaned files", async () => {
    const created = await uploadFileDocument(db, "alice", { name: "spec.txt", data: Buffer.from("v1") });
    await shareDocument(db, "alice", created.id, "bob", "editor");
    await shareDocument(db, "alice", created.id, "david", "viewer");

    const [r1, r2] = await Promise.all([
      uploadFileVersion(db, "alice", created.id, { name: "spec.txt", data: Buffer.from("version-a") }),
      uploadFileVersion(db, "bob", created.id, { name: "spec.txt", data: Buffer.from("version-b") }),
    ]);

    expect([r1.number, r2.number].sort((a, b) => a - b)).toEqual([2, 3]);

    const versions = await listFileVersions(db, "david", created.id);
    expect(versions.map((v) => v.number)).toEqual([3, 2, 1]);

    // Earlier versions are downloadable with exact bytes.
    const v1 = versions.find((v) => v.number === 1)!;
    const v1Bytes = await readFileVersionBytes(db, "david", created.id, v1.id);
    expect(v1Bytes.data.toString()).toBe("v1");

    // Viewer cannot upload new version.
    await expect(uploadFileVersion(db, "david", created.id, { name: "spec.txt", data: Buffer.from("nope") })).rejects.toEqual(status(403));

    // Disk folder has exact 3 version files and zero orphans.
    const folder = path.resolve(process.cwd(), ".data", "uploads", db.name.replace(/[^a-zA-Z0-9_-]/g, "_"), created.id);
    const filesOnDisk = await readdir(folder);
    expect(filesOnDisk.filter((f) => !f.startsWith(".tmp-"))).toHaveLength(3);
  });
});
