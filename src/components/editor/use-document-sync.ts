"use client";

import type { Editor, JSONContent } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { AddMarkStep, RemoveMarkStep } from "@tiptap/pm/transform";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, RequestError } from "@/lib/api";
import type { Attachment, Comment, DocumentDetail, Role, SyncResult, User } from "@/lib/types";

/** `blocked` means the server refused the text, so retrying the same save is pointless. */
export type SaveStatus = "saved" | "unsaved" | "saving" | "retrying" | "blocked" | "conflict" | "lost-access";

export interface Conflict { message: string; version: number }

const SAVE_DELAY_MS = 800;
const RETRY_DELAY_MS = 4000;
const SYNC_INTERVAL_MS = 4000;

const isTemporary = (error: unknown) =>
  !(error instanceof RequestError) || error.status === 0 || error.status === 429 || error.status >= 500;

/**
 * Applies someone else's version by replacing only the range that differs. The
 * cursor stays put, and undo never removes another person's work.
 */
function applyRemoteContent(editor: Editor, content: JSONContent): Transaction | undefined {
  const { state } = editor;
  const next = state.schema.nodeFromJSON(content);
  const start = state.doc.content.findDiffStart(next.content);
  const end = state.doc.content.findDiffEnd(next.content);
  if (start === null || !end) return;
  const overlap = Math.max(0, start - Math.min(end.a, end.b));
  let { tr } = state;
  tr.replace(start, end.a + overlap, next.slice(start, end.b + overlap));
  // Replacing part of a table can be "repaired" into a different table. Start over with the whole document.
  if (!tr.doc.eq(next)) tr = state.tr.replaceWith(0, state.doc.content.size, next.content);
  editor.view.dispatch(tr.setMeta("addToHistory", false).setMeta("preventUpdate", true));
  return tr;
}

const isCommentStep = (step: unknown) =>
  (step instanceof AddMarkStep || step instanceof RemoveMarkStep) && step.mark.type.name === "comment";

/** Shows a newer version, then puts this person's new comment highlights back on the same text. */
function rebaseComments(editor: Editor, content: JSONContent) {
  const { doc, schema, tr } = editor.state;
  const saved = JSON.stringify(content);
  const added: { from: number; to: number; id: string }[] = [];
  doc.descendants((node, from) => {
    for (const { type, attrs } of node.marks) {
      if (type.name === "comment" && !saved.includes(attrs.id)) added.push({ from, to: from + node.nodeSize, id: attrs.id });
    }
  });
  const quiet = (transaction: Transaction) =>
    editor.view.dispatch(transaction.setMeta("addToHistory", false).setMeta("preventUpdate", true));

  for (const { from, to, id } of added) tr.removeMark(from, to, schema.marks.comment.create({ id }));
  quiet(tr);
  const applied = applyRemoteContent(editor, content);
  const restore = editor.state.tr;
  for (const { from, to, id } of added) {
    const [start, end] = applied ? [applied.mapping.map(from, 1), applied.mapping.map(to, -1)] : [from, to];
    if (start < end) restore.addMark(start, end, schema.marks.comment.create({ id }));
  }
  quiet(restore);
}

/**
 * Autosave plus a polling heartbeat. Saves run one at a time and carry the version
 * they were based on, so the server can refuse one that would overwrite newer work.
 * Remote changes are applied only when there are no local edits.
 */
export function useDocumentSync(editor: Editor | null, initial: DocumentDetail) {
  const url = `/api/documents/${initial.id}`;
  const version = useRef(initial.version);
  const dirty = useRef(false);
  /** True when the unsaved edits include more than comment highlights. */
  const textDirty = useRef(false);
  const saving = useRef<Promise<void> | null>(null);
  const conflictRef = useRef<Conflict | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const renamedAt = useRef(0);
  const commentedAt = useRef(0);

  const [status, setStatus] = useState<SaveStatus>("saved");
  const [conflict, setConflictState] = useState<Conflict | null>(null);
  const [role, setRole] = useState<Role>(initial.role);
  const [present, setPresent] = useState<User[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [remote, setRemote] = useState({
    title: initial.title, updatedByName: initial.updatedByName, updatedAt: initial.updatedAt,
  });

  const setConflict = useCallback((next: Conflict | null) => {
    conflictRef.current = next;
    setConflictState(next);
  }, []);

  /** Shows a version the server already has. Nothing local is pending afterwards. */
  const load = useCallback((content: JSONContent, newVersion: number) => {
    if (!editor) return;
    clearTimeout(timer.current);
    applyRemoteContent(editor, content);
    version.current = newVersion;
    dirty.current = false;
    textDirty.current = false;
    setConflict(null);
    setStatus("saved");
  }, [editor, setConflict]);

  const sendOnce = useCallback(async (overwrite: boolean) => {
    if (!editor) return;
    const hadText = textDirty.current;
    dirty.current = false;
    textDirty.current = false;
    setStatus("saving");
    try {
      const result = await api<{ version: number }>(url, {
        method: "PATCH",
        json: {
          content: editor.getJSON(),
          baseVersion: overwrite ? conflictRef.current?.version : version.current,
          overwrite,
        },
      });
      version.current = result.version;
      setConflict(null);
      setStatus(dirty.current ? "unsaved" : "saved");
    } catch (error) {
      dirty.current = true;
      textDirty.current ||= hadText;
      if (isTemporary(error)) return setStatus("retrying");
      const { status: code, body } = error as RequestError;
      if (code === 409 && !textDirty.current) {
        // Only highlights were added, so there's nothing to choose between. Add them to the newer version.
        const latest = await api<DocumentDetail>(url).catch(() => null);
        if (!latest) return setStatus("retrying");
        if (!textDirty.current) {
          version.current = latest.version;
          rebaseComments(editor, latest.content);
          return setStatus("unsaved");
        }
      }
      if (code === 409) {
        setConflict({ message: errorMessage(error), version: Number(body.currentVersion) });
        setStatus("conflict");
      } else {
        setStatus(code === 403 || code === 404 ? "lost-access" : "blocked");
        setNotice(`Your latest changes aren't saved. ${errorMessage(error)}`);
      }
    }
  }, [editor, url, setConflict]);

  /** Saves now. Resolves to true when nothing is left unsaved. */
  const flush = useCallback(async (overwrite = false): Promise<boolean> => {
    clearTimeout(timer.current);
    await saving.current;
    if ((dirty.current || overwrite) && (!conflictRef.current || overwrite)) {
      const run = sendOnce(overwrite);
      saving.current = run;
      await run;
      if (saving.current === run) saving.current = null;
    }
    return !dirty.current && !conflictRef.current;
  }, [sendOnce]);

  // One place decides when the next save happens, based on how the last one went.
  useEffect(() => {
    if (status !== "unsaved" && status !== "retrying") return;
    timer.current = setTimeout(() => void flush(), status === "retrying" ? RETRY_DELAY_MS : SAVE_DELAY_MS);
    return () => clearTimeout(timer.current);
  }, [status, flush]);

  /** Call on every local edit. */
  const markDirty = useCallback((transaction: Transaction) => {
    dirty.current = true;
    if (!transaction.steps.every(isCommentStep)) textDirty.current = true;
    if (conflictRef.current || saving.current) return;
    setStatus("unsaved");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }, [flush]);

  const keepMine = useCallback(() => flush(true), [flush]);

  /** Keeps this person's draft in history, then shows the saved version. */
  const acceptTheirs = useCallback(async () => {
    if (!editor) return;
    await api(`${url}/versions`, { method: "POST", json: { content: editor.getJSON() } });
    const latest = await api<DocumentDetail>(url);
    load(latest.content, latest.version);
  }, [editor, url, load]);

  /** Call with the list a comment request returned. A heartbeat already on its way is older, so it's ignored. */
  const updateComments = useCallback((next: Comment[]) => {
    commentedAt.current = Date.now();
    setComments(next);
  }, []);

  const rename = useCallback(async (title: string) => {
    await api(url, { method: "PATCH", json: { title } });
    renamedAt.current = Date.now();
    setRemote((current) => ({ ...current, title }));
  }, [url]);

  // Heartbeat: presence, role changes, and other people's saves.
  useEffect(() => {
    if (!editor) return;
    let stopped = false;
    let running = false;
    async function tick() {
      if (document.hidden || running) return;
      running = true;
      const startedAt = Date.now();
      try {
        const result = await api<SyncResult>(`${url}/sync`, { method: "POST", json: { version: version.current } });
        if (stopped) return;
        setPresent(result.present);
        setAttachments(result.attachments);
        if (commentedAt.current <= startedAt) setComments(result.comments);
        setRole(result.role);
        setRemote((current) => ({
          title: renamedAt.current > startedAt ? current.title : result.title,
          updatedByName: result.updatedByName,
          updatedAt: result.updatedAt,
        }));
        if (result.role !== "viewer") {
          // Access came back: resume saving anything that was typed before.
          setStatus((current) => (current === "lost-access" ? (dirty.current ? "unsaved" : "saved") : current));
        }
        const idle = !dirty.current && !saving.current && !conflictRef.current;
        if (result.content && idle && result.version > version.current) {
          load(result.content, result.version);
          setNotice(`${result.updatedByName} made changes. You're looking at the latest version.`);
        }
      } catch (error) {
        if (stopped || isTemporary(error)) return;
        setStatus("lost-access");
        setNotice(errorMessage(error));
      } finally {
        running = false;
      }
    }
    void tick();
    const interval = setInterval(tick, SYNC_INTERVAL_MS);
    const onVisibility = () => void (document.hidden ? flush() : tick());
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [editor, url, load, flush]);

  // Leaving within the app: send what's pending. Closing the tab: warn. Cmd/Ctrl+S: save now.
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current || saving.current) event.preventDefault();
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "s") {
        event.preventDefault();
        void flush();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("keydown", onKey);
      void flush();
    };
  }, [flush]);

  return {
    status, conflict, role, present, remote, notice, attachments, setAttachments, comments, updateComments,
    dismissNotice: () => setNotice(null),
    markDirty, flush, keepMine, acceptTheirs, rename, load,
  };
}
