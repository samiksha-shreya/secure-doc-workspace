"use client";

import type { JSONContent } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import {
  AlertTriangle, ArrowLeft, Check, CloudOff, Download, Eye, FileDown, History, Loader2, MessageSquare, Printer, Share2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AccountMenu, DemoNotice } from "@/components/layout/app-header";
import { Attachments } from "./attachments";
import { Avatar } from "@/components/ui/avatar";
import { toast } from "@/components/ui/toast";
import { UploadButton } from "@/components/ui/upload-button";
import { api, errorMessage } from "@/lib/api";
import { documentExtensions } from "@/lib/editor/document-schema";
import { ROLE_LABEL, timeAgo } from "@/lib/format";
import { shrinkImage } from "@/lib/shrink-image";
import type { Account, Attachment, Comment, DocumentDetail } from "@/lib/types";
import { CommentsPanel } from "./comments-panel";
import { HistoryPanel } from "./history-panel";
import { ShareDialog } from "./share-dialog";
import { Toolbar } from "./toolbar";
import { useDocumentSync, type SaveStatus } from "./use-document-sync";

/** Words in the document, for every role and on first paint. */
function countWords(editor: Editor): number {
  const text = editor.state.doc.textContent.trim();
  return text ? text.split(/\s+/).length : 0;
}

const STATUS: Record<SaveStatus, { label: string; icon: React.ReactNode }> = {
  saved: { label: "Saved", icon: <Check size={14} /> },
  unsaved: { label: "Unsaved changes", icon: <Loader2 size={14} className="opacity-0" /> },
  saving: { label: "Saving…", icon: <Loader2 size={14} className="animate-spin" /> },
  retrying: { label: "Couldn't save. Retrying…", icon: <CloudOff size={14} /> },
  blocked: { label: "Not saved", icon: <AlertTriangle size={14} /> },
  conflict: { label: "Not saved: conflict", icon: <AlertTriangle size={14} /> },
  "lost-access": { label: "Not saved", icon: <AlertTriangle size={14} /> },
};

export function DocumentEditor({ initial, user }: { initial: DocumentDetail; user: Account }) {
  const [panel, setPanel] = useState<"share" | "history" | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [activeThread, setActiveThread] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; quote: string } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const syncRef = useRef<{ markDirty: (transaction: Transaction) => void; addFiles: (files: File[], at?: number) => void; adoptImages: () => void } | null>(null);

  const editor = useEditor({
    extensions: [...documentExtensions, Placeholder.configure({ placeholder: "Start writing…" })],
    content: initial.content,
    editable: initial.role !== "viewer",
    immediatelyRender: false,
    onUpdate: ({ transaction }) => {
      if (transaction.docChanged) syncRef.current?.markDirty(transaction);
      if (transaction.getMeta("uiEvent") === "paste") syncRef.current?.adoptImages();
    },
    editorProps: { attributes: { class: "doc-prose", "aria-label": "Document body", spellcheck: "true" },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])];
        // Word and Google Docs add a picture of the text. The text itself is the better paste.
        if (files.length === 0 || event.clipboardData?.getData("text/html")) return false;
        syncRef.current?.addFiles(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = [...(event.dataTransfer?.files ?? [])];
        if (moved || files.length === 0) return false;
        event.preventDefault();
        syncRef.current?.addFiles(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
        return true;
      },
    },
  });
  const sync = useDocumentSync(editor, initial);
  useEffect(() => {
    syncRef.current = { markDirty: sync.markDirty, addFiles, adoptImages };
  });

  const canEdit = sync.role !== "viewer" && sync.status !== "lost-access";
  useEffect(() => {
    editor?.setEditable(canEdit, false); // false: toggling editability is not an edit
  }, [editor, canEdit]);

  const [words, setWords] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const recount = () => setWords(countWords(editor));
    recount(); // the document is already loaded on the first paint, so it does not start at 0
    editor.on("transaction", recount);
    return () => {
      editor.off("transaction", recount);
    };
  }, [editor]);

  const startsWithTitle = editor?.state.doc.firstChild?.textContent.trim() === sync.remote.title;

  async function upload(file: File, kind: "image" | "attachment") {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", kind);
    return api<Attachment>(`/api/documents/${initial.id}/files`, { method: "POST", body: form });
  }

  /** Images go into the text. Everything else is attached to the document. */
  async function addFiles(files: File[], at?: number) {
    let position = at;
    for (const file of files) {
      try {
        if (!file.type.startsWith("image/")) {
          await attach([file]);
          continue;
        }
        const { url } = await upload(await shrinkImage(file), "image");
        const image = { type: "image", attrs: { src: url, alt: file.name } };
        if (!editor) return;
        // After the selection, not over it: the previous image is often still selected.
        const { doc, selection } = editor.state;
        editor.chain().focus().insertContentAt(Math.min(position ?? selection.to, doc.content.size), image).run();
        position = undefined;
      } catch (error) {
        toast(errorMessage(error), "error");
      }
    }
  }

  /** Images pasted from another document are copied into this one, so everyone with access can see them. */
  async function adoptImages() {
    if (!editor) return;
    const foreign = new Set<string>();
    editor.state.doc.descendants((node) => {
      const src = String(node.attrs.src ?? "");
      if (node.type.name === "image" && src.startsWith("/api/documents/") && !src.includes(initial.id)) foreign.add(src);
    });
    for (const src of foreign) {
      try {
        const response = await fetch(src);
        if (!response.ok) continue;
        const blob = await response.blob();
        const { url } = await upload(new File([blob], "image", { type: blob.type }), "image");
        const { tr } = editor.state;
        editor.state.doc.descendants((node, position) => {
          if (node.attrs.src === src) tr.setNodeAttribute(position, "src", url);
        });
        editor.view.dispatch(tr.setMeta("addToHistory", false));
      } catch (error) {
        toast(errorMessage(error), "error");
      }
    }
  }

  async function attach(files: File[]) {
    for (const file of files) {
      try {
        const added = await upload(file, "attachment");
        sync.setAttachments((current) => [...current.filter((a) => a.id !== added.id), added]);
      } catch (error) {
        toast(errorMessage(error), "error");
      }
    }
  }

  const threads = sync.comments.filter((comment) => !comment.parentId && !comment.resolved);
  const highlighted = [...threads, ...(draft ? [draft] : [])].map(({ id }) => id);
  const highlight = (id: string) => `.doc-prose [data-comment="${id}"]`;

  function openDraft() {
    if (!editor) return;
    closeDraft();
    const { from, to } = editor.state.selection;
    const id = crypto.randomUUID();
    // Marked before it's written, so the right text stays highlighted whatever happens to the selection.
    editor.chain().setMeta("addToHistory", false).setMark("comment", { id }).run();
    setDraft({ id, quote: editor.state.doc.textBetween(from, to, " ").slice(0, 300) });
    setActiveThread(null);
    setCommentsOpen(true);
  }

  function closeDraft() {
    if (!draft || !editor) return;
    const { tr, doc, schema } = editor.state;
    tr.removeMark(0, doc.content.size, schema.marks.comment.create({ id: draft.id })).setMeta("addToHistory", false);
    editor.view.dispatch(tr);
    setDraft(null);
  }

  async function startThread(body: string) {
    if (!draft) return;
    try {
      sync.updateComments(await api<Comment[]>(`/api/documents/${initial.id}/comments`, { method: "POST", json: { ...draft, body } }));
    } catch (error) {
      toast(errorMessage(error), "error");
      throw error;
    }
    setDraft(null);
    setActiveThread(draft.id);
  }

  /** Clicking highlighted text opens its thread. */
  function openThreadAt(target: EventTarget) {
    const id = (target as HTMLElement).closest<HTMLElement>("[data-comment]")?.dataset.comment;
    if (!id || !threads.some((thread) => thread.id === id)) return;
    setActiveThread(id);
    setCommentsOpen(true);
  }

  async function importInto(file: File) {
    const form = new FormData();
    form.append("file", file);
    form.append("documentId", initial.id);
    try {
      const { content, warnings } = await api<{ content: JSONContent; warnings: string[] }>("/api/import", { method: "POST", body: form });
      editor?.chain().focus().insertContent(content.content ?? []).run();
      toast(`Inserted "${file.name}" at the cursor.${warnings.length ? ` ${warnings.join(" ")}` : ""}`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  const status = STATUS[sync.status];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--paper)] print:hidden">
        {user.demo && <DemoNotice />}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
          <Link href="/documents" className="rounded-md p-1.5 hover:bg-[var(--hover)]" aria-label="Back to documents"><ArrowLeft size={18} /></Link>
          <div className="min-w-0 flex-1">
            <TitleField onRename={sync.rename} remoteTitle={sync.remote.title} editable={canEdit} />
            <p className="flex items-center gap-1.5 px-1.5 text-xs text-[var(--muted)]">
              <span className="flex items-center gap-1" aria-live="polite" data-testid="save-status">
                {canEdit ? <>{status.icon}<span>{status.label}</span></> : <><Eye size={13} /><span>View only</span></>}
              </span>
              <span aria-hidden>·</span>
              <span className="truncate">
                {sync.role === "owner" ? "Owned by you" : `${initial.owner.name}'s document · ${ROLE_LABEL[sync.role]}`}
              </span>
            </p>
          </div>

          {sync.present.length > 0 && (
            <div className="flex items-center -space-x-1.5" aria-label={`Also here: ${sync.present.map((u) => u.name).join(", ")}`}>
              {sync.present.map((person) => <Avatar key={person.id} user={person} size={28} ring />)}
              <span className="pl-3 text-xs text-[var(--muted)]">here now</span>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            {canEdit && <UploadButton label="Import" onFile={importInto} className="btn btn-ghost hidden sm:inline-flex" />}
            <div className="relative">
              <button className="btn btn-ghost" onClick={() => setExportOpen(!exportOpen)} aria-expanded={exportOpen}>
                <Download size={16} aria-hidden /> <span className="hidden sm:inline">Export</span>
              </button>
              {exportOpen && (
                <div className="absolute right-0 z-30 mt-1 w-48 rounded-xl border border-[var(--line)] bg-[var(--sheet)] p-1.5 shadow-xl" onClick={() => setExportOpen(false)}>
                  <a href={`/api/documents/${initial.id}/export`} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm hover:bg-[var(--hover)]">
                    <FileDown size={15} /> Markdown (.md)
                  </a>
                  <button onClick={() => setTimeout(() => window.print(), 50)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm hover:bg-[var(--hover)]">
                    <Printer size={15} /> PDF (print)
                  </button>
                </div>
              )}
            </div>
            <button className="btn btn-ghost" onClick={() => setCommentsOpen(!commentsOpen)} aria-expanded={commentsOpen} aria-label={`Comments (${threads.length} open)`}>
              <MessageSquare size={16} aria-hidden /> <span className="hidden sm:inline">Comments</span>
              {threads.length > 0 && <span className="text-xs text-[var(--muted)]">{threads.length}</span>}
            </button>
            {sync.role !== "viewer" && (
              <button className="btn btn-ghost" onClick={() => setPanel("history")}>
                <History size={16} aria-hidden /> <span className="hidden sm:inline">History</span>
              </button>
            )}
            <button className="btn btn-primary" onClick={() => setPanel("share")}>
              <Share2 size={16} aria-hidden /> Share
            </button>
            <AccountMenu user={user} beforeSignOut={sync.flush} />
          </div>
        </div>
        {/* Inside the sticky header so it can't scroll out of view. */}
        <div className="px-4">
        {sync.conflict && (
          <div role="alert" className="mx-auto mb-2 max-w-6xl rounded-xl border border-[var(--warn-line)] bg-[var(--warn-bg)] px-4 py-3 print:hidden">
            <p className="font-medium">{sync.conflict.message}</p>
            <p className="mt-1 text-sm">Your latest edits aren&apos;t saved. Choose which version to keep. The other one stays in version history.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={() => sync.keepMine()}>Keep my version</button>
              <button className="btn" onClick={() => sync.acceptTheirs().catch((e) => toast(errorMessage(e), "error"))}>Use their version</button>
            </div>
          </div>
        )}
        </div>
        {canEdit && editor && (
          <div className="mx-auto max-w-6xl px-3 pb-2">
            <Toolbar editor={editor} onImages={addFiles} onComment={openDraft} />
          </div>
        )}
      </header>

      {highlighted.length > 0 && (
        <style>{`
          ${highlighted.map(highlight).join(",")} { background: var(--comment); border-bottom: 2px solid var(--comment-line); cursor: pointer; }
          ${activeThread ? `${highlight(activeThread)} { background: color-mix(in srgb, var(--comment-line) 45%, transparent); }` : ""}
        `}</style>
      )}
      <div className="flex justify-center">
      <main className="min-w-0 max-w-[52rem] flex-1 px-3 pb-24 pt-6 sm:px-6">
        {sync.notice && !sync.conflict && (
          <div role="status" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--sheet)] px-4 py-2.5 text-sm print:hidden">
            <span>{sync.notice}</span>
            <button className="text-[var(--muted)] hover:text-[var(--ink)]" onClick={sync.dismissNotice}>Dismiss</button>
          </div>
        )}
        {sync.role === "viewer" && (
          <p className="mb-4 rounded-xl bg-[var(--hover)] px-4 py-2.5 text-sm print:hidden">
            You can view this document. Ask {initial.owner.name} for edit access to make changes.
          </p>
        )}

        <article className="print-sheet rounded-sm border border-[var(--line)] bg-[var(--sheet)] px-6 py-10 shadow-[0_1px_3px_var(--shadow),0_8px_24px_var(--shadow)] sm:px-16 sm:py-14">
          {!startsWithTitle && <h1 className="mb-6 hidden font-serif text-3xl font-semibold print:block">{sync.remote.title}</h1>}
          <EditorContent editor={editor} onClick={(e) => openThreadAt(e.target)} />
        </article>
        <p className="mt-3 text-right text-xs text-[var(--muted)] print:hidden">
          {words} {words === 1 ? "word" : "words"} · last edited by {sync.remote.updatedByName} {timeAgo(sync.remote.updatedAt)}
        </p>
        <Attachments
          items={sync.attachments}
          editable={canEdit}
          onAdd={attach}
          onRemoved={(id) => sync.setAttachments((current) => current.filter((a) => a.id !== id))}
        />
      </main>
      {(commentsOpen || draft) && (
        <CommentsPanel
          hidden={!commentsOpen}
          documentId={initial.id}
          comments={sync.comments}
          active={activeThread}
          draftQuote={draft?.quote ?? null}
          user={user}
          canEdit={canEdit}
          onActivate={(id) => {
            setActiveThread(id);
            document.querySelector(highlight(id))?.scrollIntoView({ block: "center", behavior: "smooth" });
          }}
          onStartThread={startThread}
          onCancelDraft={closeDraft}
          onChange={sync.updateComments}
          onClose={() => { setCommentsOpen(false); setActiveThread(null); closeDraft(); }}
        />
      )}
      </div>

      {panel === "share" && (
        <ShareDialog documentId={initial.id} title={sync.remote.title} role={sync.role} user={user} onClose={() => setPanel(null)} />
      )}
      {panel === "history" && (
        <HistoryPanel
          documentId={initial.id}
          beforeRestore={sync.flush}
          onRestored={(document) => sync.load(document.content, document.version)}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  );
}

/** Renames on blur or Enter. Escape or an empty title puts the old one back. */
function TitleField({ onRename, remoteTitle, editable }: { onRename: (title: string) => Promise<void>; remoteTitle: string; editable: boolean }) {
  const [value, setValue] = useState(remoteTitle);
  const [saved, setSaved] = useState(remoteTitle);
  const [focused, setFocused] = useState(false);

  // Pick up a rename made by someone else, unless this person is mid-edit.
  if (!focused && remoteTitle !== saved) {
    setSaved(remoteTitle);
    setValue(remoteTitle);
  }

  async function commit() {
    setFocused(false);
    const next = value.replace(/\s+/g, " ").trim();
    if (next === saved) return setValue(saved);
    if (!next) {
      setValue(saved);
      return toast("A document needs a title.", "error");
    }
    try {
      await onRename(next);
      setSaved(next);
      setValue(next);
      document.title = `${next} · Secure Docs`;
    } catch (error) {
      setValue(saved);
      toast(errorMessage(error), "error");
    }
  }

  useEffect(() => {
    document.title = `${saved} · Secure Docs`;
  }, [saved]);

  return (
    <>
      <label htmlFor="doc-title" className="sr-only">Document title</label>
      <input
        id="doc-title"
        value={value}
        readOnly={!editable}
        maxLength={200}
        onFocus={() => setFocused(true)}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") { setValue(saved); setTimeout(() => (document.activeElement as HTMLElement)?.blur()); }
        }}
        className="w-full truncate rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-lg font-semibold hover:border-[var(--line)] focus:border-[var(--accent)] focus:bg-[var(--sheet)] focus:outline-none read-only:hover:border-transparent"
      />
    </>
  );
}
