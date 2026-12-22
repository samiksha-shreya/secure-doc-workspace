import { beforeAll, describe, expect, it } from "vitest";
import { importFile } from "@/server/conversion/convert";
import { createDatabase, type Database } from "@/server/db/client";
import { createDocument, deleteDocument, getDocument, purgeDocument, saveContent, shareDocument } from "@/server/documents/documents";
import { addFile, createFromImport, listAttachments, readFile, removeAttachment } from "@/server/documents/files";

let db: Database;
let id: string;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const status = (code: number) => expect.objectContaining({ status: code });

beforeAll(async () => {
  db = await createDatabase({});
  id = (await createDocument(db, "alice", { title: "Files" })).id;
  await shareDocument(db, "alice", id, "david", "viewer");
});

describe("images and attachments", () => {
  it("returns the same bytes to everyone with access, and nothing to anyone else", async () => {
    const file = await addFile(db, "alice", id, { name: "notes.pdf", data: Buffer.from([0, 1, 255]), kind: "attachment" });
    expect([...(await readFile(db, "david", id, file.id)).data]).toEqual([0, 1, 255]);
    expect((await listAttachments(db, "david", id)).map((a) => a.name)).toEqual(["notes.pdf"]);
    await expect(readFile(db, "charlie", id, file.id)).rejects.toEqual(status(404));
    const other = (await createDocument(db, "charlie", { title: "Other" })).id;
    await expect(readFile(db, "charlie", other, file.id)).rejects.toEqual(status(404));
  });

  it("lets only editors add and remove", async () => {
    const file = await addFile(db, "alice", id, { name: "a.txt", data: Buffer.from("a"), kind: "attachment" });
    await expect(addFile(db, "david", id, { name: "b.txt", data: Buffer.from("b"), kind: "attachment" })).rejects.toEqual(status(403));
    await expect(removeAttachment(db, "david", id, file.id)).rejects.toEqual(status(403));
    await removeAttachment(db, "alice", id, file.id);
    await expect(readFile(db, "alice", id, file.id)).rejects.toEqual(status(404));
  });

  it("checks what an image really is, and limits size", async () => {
    const page = Buffer.from("<script>alert(1)</script>");
    await expect(addFile(db, "alice", id, { name: "x.png", data: page, kind: "image" })).rejects.toEqual(status(415));
    await expect(addFile(db, "alice", id, { name: "x", data: Buffer.alloc(0), kind: "attachment" })).rejects.toEqual(status(400));
    await expect(addFile(db, "alice", id, { name: "x", data: Buffer.alloc(4 * 1024 * 1024 + 1), kind: "attachment" })).rejects.toEqual(status(413));
  });

  it("accepts stored images in a document, but not embedded data", async () => {
    const image = await addFile(db, "alice", id, { name: "dot.png", data: PNG, kind: "image" });
    const withImage = (src: string) => ({ type: "doc", content: [{ type: "image", attrs: { src } }] });
    await saveContent(db, "alice", id, { content: withImage(image.url), baseVersion: 1 });
    await expect(saveContent(db, "alice", id, { content: withImage("data:image/png;base64,AAAA"), baseVersion: 2 })).rejects.toEqual(status(400));
  });

  it("stores the images of an imported file with the new document", async () => {
    const imported = await importFile("a.md", Buffer.from("![remote](https://example.com/a.png)"));
    expect(imported.warnings).toEqual([]);
    const withPlaceholder = {
      ...imported,
      images: [{ name: "one", data: PNG }],
      content: { type: "doc", content: [{ type: "image", attrs: { src: "import:0" } }] },
    };
    const created = await createFromImport(db, "alice", withPlaceholder);
    const src = (await getDocument(db, "alice", created.id)).content.content?.[0].attrs?.src as string;
    expect((await readFile(db, "alice", created.id, src.split("/").pop()!)).type).toBe("image/png");
    await deleteDocument(db, "alice", created.id);
    expect(await db.domain.File.countDocuments({ documentId: created.id })).toBe(1);
    await purgeDocument(db, "alice", created.id);
    expect(await db.domain.File.countDocuments({ documentId: created.id })).toBe(0);
  });
});
