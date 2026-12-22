import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { documentText, isValidDocument } from "@/lib/editor/document-schema";
import { documentToMarkdown, importFile, markdownToDocument } from "@/server/conversion/convert";

const importText = (name: string, text: string) => importFile(name, Buffer.from(text));

describe("importing files", () => {
  it("keeps Markdown structure", async () => {
    const { title, content } = await importText("Notes.md", "# Hi\n\nSome **bold** and *italic*\n\n- one\n- two\n\n1. first");
    expect(title).toBe("Notes");
    expect(content.content?.map((n) => n.type)).toEqual(["heading", "paragraph", "bulletList", "orderedList"]);
    expect(isValidDocument(content)).toBe(true);
  });

  it("keeps formatting from a real Word file", async () => {
    const { content, warnings } = await importFile("sample.docx", readFileSync("tests/fixtures/sample.docx"));
    const json = JSON.stringify(content);
    expect(content.content?.[0].type).toBe("heading");
    for (const type of ["bold", "italic", "underline", "bulletList", "orderedList", "table"]) expect(json).toContain(`"${type}"`);
    expect(warnings).toEqual([]);
    expect(isValidDocument(content)).toBe(true);
  });

  it("keeps every line of plain text, without interpreting it", async () => {
    const { content } = await importText("a.txt", "# not a heading\r\n\r\n<b>literal</b>\n");
    expect(content.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "# not a heading" }] },
      { type: "paragraph" },
      { type: "paragraph", content: [{ type: "text", text: "<b>literal</b>" }] },
    ]);
  });

  it("drops scripts and unsafe links", async () => {
    const { content } = await importText("x.md", "<script>alert(1)</script>\n\n[click](javascript:alert(1))");
    expect(JSON.stringify(content)).not.toMatch(/javascript:|alert\(1\)<|script/);
  });

  it("explains what's wrong with files it can't import", async () => {
    await expect(importText("photo.png", "x")).rejects.toMatchObject({ status: 415 });
    await expect(importText("empty.txt", "")).rejects.toMatchObject({ status: 400 });
    await expect(importText("fake.docx", "not a zip")).rejects.toMatchObject({ status: 422 });
    await expect(importFile("latin.txt", Buffer.from([0xff, 0xfe, 0x00]))).rejects.toMatchObject({ status: 415 });
    await expect(importFile("big.txt", Buffer.alloc(2 * 1024 * 1024 + 1, "a"))).rejects.toMatchObject({ status: 413 });
  });
});

describe("exporting Markdown", () => {
  it("survives a round trip", () => {
    const source = markdownToDocument(
      "# Title\n\nA **bold** *italic* <u>underlined</u> ~~struck~~ [link](https://example.com)\n\n- a\n  - nested\n\n1. x\n\n> quote\n\n```\ncode\n```\n\n- [x] done\n- [ ] not done\n\n| Name | Price |\n| --- | --- |\n| **A** | 1 \\| 2 |",
    );
    expect(markdownToDocument(documentToMarkdown("Title", source))).toEqual(source);
  });

  it("writes checklists and tables as Markdown", () => {
    const source = "- [x] done\n- [ ] not done\n\n| Name | Price |\n| --- | --- |\n| A | 1 |";
    expect(documentToMarkdown("T", markdownToDocument(source))).toBe(`# T\n\n${source}\n`);
  });

  it("keeps text that looks like HTML", () => {
    const text = "Use the <title> tag, and a <name> here";
    const markdown = documentToMarkdown("T", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    expect(documentText(markdownToDocument(markdown))).toBe(`T ${text}`);
  });

  it("adds the title only when the document doesn't already start with it", () => {
    expect(documentToMarkdown("Plan", markdownToDocument("Body"))).toBe("# Plan\n\nBody\n");
    expect(documentToMarkdown("Plan", markdownToDocument("# Plan\n\nBody"))).toBe("# Plan\n\nBody\n");
  });
});
