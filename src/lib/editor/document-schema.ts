import type { Node } from "@tiptap/pm/model";
import { getSchema, type JSONContent } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import { Code } from "@tiptap/extension-code";
import { CodeBlock } from "@tiptap/extension-code-block";
import { Link } from "@tiptap/extension-link";
import StarterKit from "@tiptap/starter-kit";
import { CommentMark } from "./comment-mark";
import { isSafeTextFormat, TextFormat } from "./text-format";

export const ALIGNMENTS = ["left", "center", "right", "justify"];

/**
 * The single definition of what a document may contain. The browser editor, the
 * file importer, the exporter and server-side validation all use it, so nothing
 * can be stored that the editor cannot open.
 */
export const documentExtensions = [
  Image.extend({
    // Pasted images from elsewhere stay where they are. Embedded data is uploaded instead.
    // `import:` marks an image still inside a file being converted.
    parseHTML: () => [{ tag: 'img[src^="https://"], img[src^="/api/documents/"], img[src^="import:"]' }],
  }).configure({ resize: { enabled: true, alwaysPreserveAspectRatio: true, minWidth: 40, minHeight: 40 } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit.configure({ table: { resizable: true } }),
  TextAlign.configure({ types: ["heading", "paragraph"], alignments: ALIGNMENTS, defaultAlignment: null }),
  TextStyle,
  TextFormat,
  CommentMark,
  // Comments can sit on code. Links lose their class, which could otherwise restyle them to cover the page.
  Code.extend({ excludes: "" }),
  CodeBlock.extend({ marks: "comment" }),
  Link.extend({
    addAttributes() {
      const attributes: Record<string, object> = { ...this.parent?.() };
      delete attributes.class;
      return attributes;
    },
  }).configure({ openOnClick: false, defaultProtocol: "https" }),
  StarterKit.configure({
    code: false,
    codeBlock: false,
    link: false,
    heading: { levels: [1, 2, 3] },
  }),
];

const schema = getSchema(documentExtensions);

export const EMPTY_DOCUMENT: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

const IMAGE_URL = /^(https:\/\/|\/api\/documents\/[0-9a-f-]{36}\/files\/[0-9a-f-]{36}$)/;

// Control characters and spaces are ignored because browsers ignore them in URLs too.
const isUnsafeUrl = (url: unknown) =>
  /^(javascript|data|vbscript):/i.test(String(url ?? "").replace(/[\u0000-\u0020]/g, ""));

const UUID = /^[0-9a-f-]{36}$/;
// A cell that claims to span millions of columns would freeze everyone's editor.
const isSpan = (value: unknown) => value === undefined || (Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 100);
const isOptionalNumber = (value: unknown) => value == null || typeof value === "number";

/** The schema checks structure. This checks the values that end up in URLs and styles. */
function hasSafeAttributes({ type, attrs, marks }: Node): boolean {
  if (type.name === "image" && !(IMAGE_URL.test(attrs.src) && isOptionalNumber(attrs.width) && isOptionalNumber(attrs.height))) return false;
  if (attrs.textAlign != null && !ALIGNMENTS.includes(attrs.textAlign)) return false;
  if (attrs.colwidth != null && !(Array.isArray(attrs.colwidth) && attrs.colwidth.every(isOptionalNumber))) return false;
  if (attrs.language != null && !/^[\w+#.-]{0,40}$/.test(attrs.language)) return false; // Becomes a class name.
  if (!isSpan(attrs.colspan) || !isSpan(attrs.rowspan)) return false;
  return marks.every((mark) =>
    mark.type.name === "link" ? !isUnsafeUrl(mark.attrs.href)
    : mark.type.name === "comment" ? UUID.test(mark.attrs.id)
    : mark.type.name === "textStyle" ? isSafeTextFormat(mark.attrs)
    : true,
  );
}

export function isValidDocument(content: unknown): content is JSONContent {
  try {
    const node = schema.nodeFromJSON(content);
    node.check();
    let safe = node.type.name === "doc";
    node.descendants((child) => {
      if (!hasSafeAttributes(child)) safe = false;
    });
    return safe;
  } catch {
    return false;
  }
}

/** Plain text with a space between blocks. Used for list previews. */
export function documentText(content: JSONContent): string {
  const parts: string[] = [];
  const visit = (node: JSONContent) => {
    if (node.text) parts.push(node.text);
    node.content?.forEach(visit);
    if (node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock") parts.push(" ");
  };
  visit(content);
  return parts.join("").replace(/\s+/g, " ").trim();
}
