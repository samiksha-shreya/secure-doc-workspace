"use client";

import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, Code, ImagePlus, Italic, Link2, List, ListChecks, ListOrdered, MessageSquarePlus, Minus, Quote, Redo2, RemoveFormatting, Strikethrough, Table, Underline, Undo2,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Popover } from "@/components/ui/popover";
import { FONT_SIZES, FONTS, HIGHLIGHTS, TEXT_COLORS } from "@/lib/editor/text-format";

const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify };
const SELECT = "rounded-md border border-transparent bg-transparent px-1 py-1 text-sm hover:bg-[var(--hover)]";
const ICON_BUTTON = "block rounded-md p-1.5 text-[var(--ink)] hover:bg-[var(--hover)]";

const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const mod = isMac ? "⌘" : "Ctrl+";

function ToolButton({
  label, shortcut, active, disabled, onClick, children,
}: { label: string; shortcut?: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      data-tip={shortcut ? `${label}  ${shortcut}` : label}
      className={`tip rounded-md p-1.5 ${active ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--ink)] hover:bg-[var(--hover)]"} disabled:opacity-35`}
    >
      {children}
    </button>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px bg-[var(--line)]" aria-hidden />;

export function Toolbar({
  editor, onImages, onComment,
}: { editor: Editor; onImages: (files: File[]) => void; onComment: () => void }) {
  const imageInput = useRef<HTMLInputElement>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive("heading", { level: 1 }) ? "h1"
        : e.isActive("heading", { level: 2 }) ? "h2"
        : e.isActive("heading", { level: 3 }) ? "h3"
        : e.isActive("codeBlock") ? "code" : "p",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      checklist: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      hasText: e.state.doc.textBetween(e.state.selection.from, e.state.selection.to).trim() !== "",
      inTable: e.isActive("table"),
      align: (["center", "right", "justify"] as const).find((align) => e.isActive({ textAlign: align })) ?? ("left" as const),
      format: e.getAttributes("textStyle") as { color?: string; highlight?: string; font?: string; size?: number },
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("");
  const chain = () => editor.chain().focus();

  const AlignIcon = ALIGN_ICONS[state.align];

  function setFormat(attrs: { color?: string | null; highlight?: string | null; font?: string | null; size?: number | null }) {
    chain().setMark("textStyle", attrs).removeEmptyTextStyle().run();
  }

  /** Keeps comments: they're attached to the text, but they aren't formatting. */
  function clearFormatting() {
    const marks = Object.keys(editor.schema.marks).filter((name) => name !== "comment");
    marks.reduce((all, name) => all.unsetMark(name), chain()).clearNodes().run();
  }

  function setBlock(value: string) {
    if (value === "p") chain().setParagraph().run();
    else if (value === "code") chain().setCodeBlock().run();
    else chain().setHeading({ level: Number(value[1]) as 1 | 2 | 3 }).run();
  }

  function openLink() {
    setHref((editor.getAttributes("link").href as string | undefined) ?? "");
    setLinkOpen(true);
  }

  function applyLink(event: React.FormEvent) {
    event.preventDefault();
    const value = href.trim();
    if (!value) chain().extendMarkRange("link").unsetLink().run();
    else {
      const address = /^(https?:|mailto:)/i.test(value) ? value : `https://${value}`;
      if (editor.state.selection.empty && !state.link) {
        chain().insertContent({ type: "text", text: value, marks: [{ type: "link", attrs: { href: address } }] }).run();
      } else chain().extendMarkRange("link").setLink({ href: address }).run();
    }
    setLinkOpen(false);
  }

  return (
    <div role="toolbar" aria-label="Formatting" className="relative flex flex-wrap items-center gap-0.5">
      <ToolButton label="Undo" shortcut={`${mod}Z`} disabled={!state.canUndo} onClick={() => chain().undo().run()}><Undo2 size={17} /></ToolButton>
      <ToolButton label="Redo" shortcut={`${mod}Shift+Z`} disabled={!state.canRedo} onClick={() => chain().redo().run()}><Redo2 size={17} /></ToolButton>
      <Divider />
      <label className="sr-only" htmlFor="block-style">Text style</label>
      <select
        id="block-style"
        value={state.block}
        onChange={(e) => setBlock(e.target.value)}
        className="rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm hover:bg-[var(--hover)]"
      >
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
        <option value="code">Code block</option>
      </select>
      <label className="sr-only" htmlFor="font">Font</label>
      <select id="font" className={SELECT} value={state.format.font ?? "serif"} onChange={(e) => setFormat({ font: e.target.value === "serif" ? null : e.target.value })}>
        {Object.entries(FONTS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
      <label className="sr-only" htmlFor="font-size">Font size</label>
      <select id="font-size" className={SELECT} value={state.format.size ?? ""} onChange={(e) => setFormat({ size: Number(e.target.value) || null })}>
        <option value="">Auto</option>
        {FONT_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
      </select>
      <Divider />
      <ToolButton label="Bold" shortcut={`${mod}B`} active={state.bold} onClick={() => chain().toggleBold().run()}><Bold size={17} /></ToolButton>
      <ToolButton label="Italic" shortcut={`${mod}I`} active={state.italic} onClick={() => chain().toggleItalic().run()}><Italic size={17} /></ToolButton>
      <ToolButton label="Underline" shortcut={`${mod}U`} active={state.underline} onClick={() => chain().toggleUnderline().run()}><Underline size={17} /></ToolButton>
      <ToolButton label="Strikethrough" shortcut={`${mod}Shift+S`} active={state.strike} onClick={() => chain().toggleStrike().run()}><Strikethrough size={17} /></ToolButton>
      <ToolButton label="Inline code" shortcut={`${mod}E`} active={state.code} onClick={() => chain().toggleCode().run()}><Code size={17} /></ToolButton>
      <Popover
        label="Text colour and highlight"
        buttonClass={ICON_BUTTON}
        panelClass="w-56"
        trigger={<Baseline size={17} style={{ color: state.format.color, background: state.format.highlight }} />}
      >
        {(close) => (
          <>
            <Swatches title="Text colour" colors={TEXT_COLORS} current={state.format.color} onPick={(color) => { setFormat({ color }); close(); }} />
            <Swatches title="Highlight" colors={HIGHLIGHTS} current={state.format.highlight} onPick={(highlight) => { setFormat({ highlight }); close(); }} />
          </>
        )}
      </Popover>
      <ToolButton label="Link" active={state.link} onClick={openLink}><Link2 size={17} /></ToolButton>
      <ToolButton label="Insert image" onClick={() => imageInput.current?.click()}><ImagePlus size={17} /></ToolButton>
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        hidden
        aria-label="Insert image"
        onChange={(e) => {
          onImages([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      <ToolButton label="Insert table" active={state.inTable} disabled={state.inTable} onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table size={17} /></ToolButton>
      <Divider />
      <Popover label="Alignment" buttonClass={ICON_BUTTON} panelClass="flex gap-0.5" trigger={<AlignIcon size={17} />}>
        {(close) => Object.entries(ALIGN_ICONS).map(([align, Icon]) => (
          <ToolButton key={align} label={`Align ${align}`} active={state.align === align} onClick={() => { (align === "left" ? chain().unsetTextAlign() : chain().setTextAlign(align)).run(); close(); }}>
            <Icon size={17} />
          </ToolButton>
        ))}
      </Popover>
      <ToolButton label="Bulleted list" shortcut={`${mod}Shift+8`} active={state.bullet} onClick={() => chain().toggleBulletList().run()}><List size={17} /></ToolButton>
      <ToolButton label="Numbered list" shortcut={`${mod}Shift+7`} active={state.ordered} onClick={() => chain().toggleOrderedList().run()}><ListOrdered size={17} /></ToolButton>
      <ToolButton label="Checklist" shortcut={`${mod}Shift+9`} active={state.checklist} onClick={() => chain().toggleTaskList().run()}><ListChecks size={17} /></ToolButton>
      <ToolButton label="Quote" shortcut={`${mod}Shift+B`} active={state.quote} onClick={() => chain().toggleBlockquote().run()}><Quote size={17} /></ToolButton>
      <ToolButton label="Divider line" onClick={() => chain().setHorizontalRule().run()}><Minus size={17} /></ToolButton>
      <ToolButton label="Clear formatting" onClick={() => clearFormatting()}><RemoveFormatting size={17} /></ToolButton>

      <Divider />
      <ToolButton label="Comment" disabled={!state.hasText} onClick={onComment}><MessageSquarePlus size={17} /></ToolButton>

      {state.inTable && (
        // Floats, so the page doesn't move under the pointer when the cursor enters or leaves a table.
        <div role="group" aria-label="Table" className="absolute left-0 top-full z-20 mt-2 flex flex-wrap gap-0.5 rounded-xl border border-[var(--line)] bg-[var(--sheet)] p-1 text-xs shadow-lg">
          <TableButton onClick={() => chain().addRowAfter().run()}>Add row</TableButton>
          <TableButton onClick={() => chain().addColumnAfter().run()}>Add column</TableButton>
          <TableButton onClick={() => chain().deleteRow().run()}>Delete row</TableButton>
          <TableButton onClick={() => chain().deleteColumn().run()}>Delete column</TableButton>
          <TableButton onClick={() => chain().mergeOrSplit().run()}>Merge or split cells</TableButton>
          <TableButton onClick={() => chain().toggleHeaderRow().run()}>Header row</TableButton>
          <TableButton onClick={() => chain().deleteTable().run()}>Delete table</TableButton>
        </div>
      )}

      {linkOpen && (
        <form onSubmit={applyLink} className="absolute left-0 top-full z-30 mt-2 flex w-80 gap-2 rounded-xl border border-[var(--line)] bg-[var(--sheet)] p-2 shadow-xl">
          <label className="sr-only" htmlFor="link-href">Link address</label>
          <input
            id="link-href"
            autoFocus
            className="input"
            placeholder="https://example.com"
            value={href}
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setLinkOpen(false)}
          />
          <button className="btn btn-primary" type="submit">{href.trim() ? "Apply" : "Remove"}</button>
        </form>
      )}
    </div>
  );
}

function TableButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} className="rounded-md px-2 py-1 hover:bg-[var(--hover)]">
      {children}
    </button>
  );
}

function Swatches({
  title, colors, current, onPick,
}: { title: string; colors: Record<string, string>; current?: string; onPick: (color: string | null) => void }) {
  return (
    <div role="group" aria-label={title} className="p-1">
      <p className="mb-1.5 text-xs text-[var(--muted)]">{title}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {Object.entries(colors).map(([name, value]) => (
          <button
            key={name}
            type="button"
            aria-label={`${title}: ${name}`}
            title={name}
            aria-pressed={current === value}
            onClick={() => onPick(value)}
            className="h-5 w-5 rounded-full border border-[var(--line)] aria-pressed:ring-2 aria-pressed:ring-[var(--accent)]"
            style={{ background: value }}
          />
        ))}
        <button type="button" onClick={() => onPick(null)} className="rounded px-1.5 py-0.5 text-xs hover:bg-[var(--hover)]">None</button>
      </div>
    </div>
  );
}
