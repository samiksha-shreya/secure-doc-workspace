import type { JSONContent } from "@tiptap/core";
import { generateHTML } from "@tiptap/html";
import { documentExtensions } from "@/lib/editor/document-schema";

const PREVIEW_BLOCKS = 8;

/** HTML for the small page on a document card. Rendered through the schema, so only known markup comes out. */
export const previewHtml = (content: JSONContent) =>
  generateHTML({ type: "doc", content: content.content?.slice(0, PREVIEW_BLOCKS) ?? [] }, documentExtensions);
