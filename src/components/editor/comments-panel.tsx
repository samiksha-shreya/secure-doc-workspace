"use client";

import { Check, RotateCcw, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { toast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { Comment, User } from "@/lib/types";

export function CommentsPanel({
  hidden, documentId, comments, active, draftQuote, user, canEdit, onActivate, onStartThread, onCancelDraft, onChange, onClose,
}: {
  /** Kept on the page while a comment is being written, so closing the panel doesn't lose it. */
  hidden: boolean;
  documentId: string;
  comments: Comment[];
  /** The thread whose text was clicked. */
  active: string | null;
  /** Text selected for a new thread, or null when none is being written. */
  draftQuote: string | null;
  user: User;
  canEdit: boolean;
  onActivate: (threadId: string) => void;
  onStartThread: (body: string) => Promise<void>;
  onCancelDraft: () => void;
  onChange: (comments: Comment[]) => void;
  onClose: () => void;
}) {
  const [resolvedChosen, setShowResolved] = useState(false);
  const showResolved = resolvedChosen && draftQuote === null;
  const threads = comments.filter((comment) => !comment.parentId);
  const resolvedCount = threads.filter((thread) => thread.resolved).length;
  const visible = threads.filter((thread) => thread.resolved === showResolved);
  const url = `/api/documents/${documentId}/comments`;

  async function send(path: string, method: "POST" | "PATCH" | "DELETE", json?: object) {
    try {
      onChange(await api<Comment[]>(path, { method, json }));
      return true;
    } catch (error) {
      toast(errorMessage(error), "error");
      return false;
    }
  }

  function remove(comment: Comment) {
    const replies = comments.filter((reply) => reply.parentId === comment.id).length;
    if (replies && !confirm("Delete this thread and its replies? This can't be undone.")) return;
    void send(`${url}/${comment.id}`, "DELETE");
  }

  return (
    <aside
      hidden={hidden}
      aria-label="Comments"
      className="fixed inset-x-0 bottom-0 z-30 max-h-[65vh] overflow-y-auto rounded-t-2xl border border-[var(--line)] bg-[var(--paper)] p-3 shadow-2xl lg:sticky lg:top-32 lg:mt-6 lg:max-h-[calc(100vh-9rem)] lg:w-80 lg:shrink-0 lg:self-start lg:rounded-none lg:border-0 lg:p-1 lg:shadow-none print:hidden"
    >
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="font-semibold">{showResolved ? "Resolved" : "Comments"}</h2>
        <div className="flex items-center gap-1">
          {(resolvedCount > 0 || showResolved) && (
            <button className="rounded-md px-2 py-1 text-xs text-[var(--muted)] hover:bg-[var(--hover)]" onClick={() => setShowResolved(!showResolved)}>
              {showResolved ? "Show open" : `Resolved (${resolvedCount})`}
            </button>
          )}
          <button className="rounded-md p-1 hover:bg-[var(--hover)]" aria-label="Close comments" onClick={onClose}><X size={16} /></button>
        </div>
      </div>

      {draftQuote !== null && (
        <div className="mb-3 rounded-xl border border-[var(--accent)] bg-[var(--sheet)] p-3">
          <Quote text={draftQuote} />
          <Composer label="New comment" submitLabel="Comment" autoFocus onSubmit={async (body) => { await onStartThread(body); setShowResolved(false); }} onCancel={onCancelDraft} />
        </div>
      )}

      {visible.length === 0 && draftQuote === null && (
        <p className="px-1 text-sm text-[var(--muted)]">
          {showResolved ? "No resolved comments." : canEdit ? "No open comments. Select some text and choose Comment in the toolbar." : "No open comments."}
        </p>
      )}

      <ul className="space-y-3">
        {visible.map((thread) => (
          <li
            key={thread.id}
            ref={(element) => { if (active === thread.id) element?.scrollIntoView({ block: "nearest" }); }}
            onClick={() => { if (active !== thread.id) onActivate(thread.id); }}
            className={`rounded-xl border bg-[var(--sheet)] p-3 ${active === thread.id ? "border-[var(--accent)]" : "border-[var(--line)]"}`}
          >
            <Quote text={thread.quote} />
            <ul className="space-y-3">
              {[thread, ...comments.filter((comment) => comment.parentId === thread.id)].map((comment) => (
                <li key={comment.id} className="text-sm">
                  <div className="flex items-center gap-2">
                    <Avatar user={comment.author} size={22} />
                    <span className="truncate font-medium">{comment.author.name}</span>
                    <span className="flex-1 whitespace-nowrap text-xs text-[var(--muted)]">{timeAgo(comment.createdAt)}</span>
                    {canEdit && comment.author.id === user.id && (
                      <IconButton label={comment === thread ? "Delete thread" : "Delete reply"} onClick={() => remove(comment)}><Trash2 size={14} /></IconButton>
                    )}
                    {canEdit && comment === thread && (
                      <IconButton label={thread.resolved ? "Reopen" : "Resolve"} onClick={() => send(`${url}/${thread.id}`, "PATCH", { resolved: !thread.resolved })}>
                        {thread.resolved ? <RotateCcw size={14} /> : <Check size={16} />}
                      </IconButton>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words">{comment.body}</p>
                </li>
              ))}
            </ul>
            {canEdit && active === thread.id && (
              <div className="mt-3">
                <Composer
                  label="Reply"
                  submitLabel="Reply"
                  onSubmit={async (body) => {
                    if (!(await send(url, "POST", { id: crypto.randomUUID(), parentId: thread.id, body }))) throw new Error();
                  }}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}

const Quote = ({ text }: { text: string }) => (
  <p className="mb-2 line-clamp-2 border-l-2 border-[var(--comment-line)] pl-2 text-xs text-[var(--muted)]">{text}</p>
);

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} data-tip={label} data-tip-side="left" onClick={(e) => { e.stopPropagation(); onClick(); }} className="tip rounded-md p-1 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--ink)]">
      {children}
    </button>
  );
}

/** `onSubmit` reports its own errors and throws, so the text stays in the box to try again. */
function Composer({
  label, submitLabel, autoFocus, onSubmit, onCancel,
}: { label: string; submitLabel: string; autoFocus?: boolean; onSubmit: (body: string) => Promise<void>; onCancel?: () => void }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!body.trim() || busy) return;
    setBusy(true);
    await onSubmit(body).then(() => setBody(""), () => {});
    setBusy(false);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <textarea
        aria-label={label}
        placeholder={label}
        autoFocus={autoFocus}
        rows={2}
        maxLength={5000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); }
          if (e.key === "Escape") onCancel?.();
        }}
        className="w-full resize-y rounded-lg border border-[var(--line)] bg-transparent px-2.5 py-1.5 text-sm"
      />
      {(onCancel || body) && (
        <div className="mt-1.5 flex justify-end gap-2">
          <button type="button" className="btn" onClick={() => { setBody(""); onCancel?.(); }}>Cancel</button>
          <button className="btn btn-primary" disabled={!body.trim() || busy}>{submitLabel}</button>
        </div>
      )}
    </form>
  );
}
