"use client";

import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { Bold, Check, Heading2, Highlighter, Italic, ListChecks } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { documentExtensions } from "@/lib/editor/document-schema";
import { HIGHLIGHTS } from "@/lib/editor/text-format";
import { RemoteCursor, setCursor, typeAtCursor } from "./remote-cursor";

const MAYA = { name: "Maya", color: "#8b2f5c" };
const BEN = { name: "Ben", color: "#1f5f8b" };
const person = ({ name, color }: typeof MAYA) => ({ id: name, name, username: name.toLowerCase(), color });

const START = `
  <h2>Friday dinner</h2>
  <p>Eight of us, at Maya's, from <span data-comment="time">7 pm</span>. Bring one thing and tell the others here.</p>
  <ul data-type="taskList">
    <li data-type="taskItem" data-checked="false"><p>Wine</p></li>
    <li data-type="taskItem" data-checked="true"><p>Big salad</p></li>
    <li data-type="taskItem" data-checked="false"><p></p></li>
  </ul>`;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The position just after `text`, or null if the visitor has changed it. */
function after(editor: Editor, text: string): number | null {
  let found: number | null = null;
  editor.state.doc.descendants((node, position) => {
    const index = found === null && node.isText ? node.text!.indexOf(text) : -1;
    if (index >= 0) found = position + index + text.length;
  });
  return found;
}

function emptyTask(editor: Editor): number | null {
  let found: number | null = null;
  editor.state.doc.descendants((node, position, parent) => {
    if (parent?.type.name === "taskItem" && node.type.name === "paragraph" && node.content.size === 0) found = position + 1;
  });
  return found;
}

async function type(editor: Editor, who: typeof MAYA, position: number | null, text: string) {
  if (position === null || editor.isDestroyed) return;
  setCursor(editor, { ...who, position });
  await wait(700);
  for (const character of text) {
    if (editor.isDestroyed) return;
    typeAtCursor(editor, character);
    await wait(45 + Math.random() * 60);
  }
  await wait(900);
}

/** The real editor, with two teammates already writing in it. Visitors can type too. */
export function LiveDocument() {
  const [comment, setComment] = useState<"waiting" | "open" | "resolved">("waiting");
  const editor = useEditor({
    extensions: [...documentExtensions, RemoteCursor],
    content: START,
    immediatelyRender: false,
    editorProps: { attributes: { class: "doc-prose", "aria-label": "Try the editor", spellcheck: "false" } },
  });

  useEffect(() => {
    if (!editor) return;
    let stopped = false;
    void (async () => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setComment("open");
      await wait(2600);
      if (stopped) return;
      await type(editor, BEN, emptyTask(editor), "Bread from the corner place");
      if (stopped || editor.isDestroyed) return;
      await type(editor, MAYA, after(editor, "Wine"), ", two bottles");
      if (stopped || editor.isDestroyed) return;
      setCursor(editor, null);
      setComment("open");
    })();
    return () => { stopped = true; };
  }, [editor]);

  async function resolve() {
    setComment("resolved");
    const position = editor && after(editor, "7");
    if (editor && position !== null) {
      await type(editor, MAYA, position, ":30");
      if (!editor.isDestroyed) setCursor(editor, null);
    }
  }

  return (
    <div className="live-document relative" data-comment-state={comment}>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--sheet)] shadow-[0_2px_6px_var(--shadow),0_30px_60px_var(--shadow)]">
        <div className="flex items-center gap-1 border-b border-[var(--line)] px-3 py-2">
          {editor && <MiniToolbar editor={editor} />}
          <span className="ml-auto flex -space-x-1.5">
            {[MAYA, BEN].map((someone) => <Avatar key={someone.name} user={person(someone)} size={26} />)}
          </span>
        </div>
        <div className="min-h-[21rem] px-7 py-7 sm:px-11 lg:min-h-[27rem]"><EditorContent editor={editor} /></div>
      </div>

      {comment !== "waiting" && (
        <div className={`comment-card ${comment === "resolved" ? "comment-card-resolved" : ""}`}>
          <div className="flex items-center gap-2 text-sm">
            <Avatar user={person(BEN)} size={22} /> <strong className="font-medium">Ben</strong>
            <button onClick={resolve} disabled={comment === "resolved"} className="btn ml-auto !px-2 !py-1 !text-xs"><Check size={13} aria-hidden /> Resolve</button>
          </div>
          <p className="mt-1.5 text-sm">Can we say 7:30? My train gets in at 7.</p>
        </div>
      )}
    </div>
  );
}

function MiniToolbar({ editor }: { editor: Editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"), italic: e.isActive("italic"), heading: e.isActive("heading"), checklist: e.isActive("taskList"),
      highlight: Boolean(e.getAttributes("textStyle").highlight),
    }),
  });
  const chain = () => editor.chain().focus();
  const tools = [
    { label: "Bold", on: active.bold, icon: Bold, run: () => chain().toggleBold().run() },
    { label: "Italic", on: active.italic, icon: Italic, run: () => chain().toggleItalic().run() },
    {
      label: "Highlight", on: active.highlight, icon: Highlighter,
      run: () => chain().setMark("textStyle", { highlight: active.highlight ? null : HIGHLIGHTS.Yellow }).run(),
    },
    { label: "Heading", on: active.heading, icon: Heading2, run: () => chain().toggleHeading({ level: 2 }).run() },
    { label: "Checklist", on: active.checklist, icon: ListChecks, run: () => chain().toggleTaskList().run() },
  ];
  return tools.map(({ label, on, icon: Icon, run }) => (
    <button
      key={label} type="button" aria-label={label} aria-pressed={on} data-tip={label}
      onMouseDown={(e) => e.preventDefault()} onClick={run}
      className="tip rounded-md p-1.5 hover:bg-[var(--hover)] aria-pressed:bg-[var(--accent-soft)] aria-pressed:text-[var(--accent)]"
    >
      <Icon size={17} />
    </button>
  ));
}
