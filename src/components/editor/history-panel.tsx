"use client";

import { generateHTML, type JSONContent } from "@tiptap/core";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { documentExtensions } from "@/lib/editor/document-schema";
import { timeAgo } from "@/lib/format";
import type { DocumentDetail, VersionSummary } from "@/lib/types";

export function HistoryPanel({
  documentId, beforeRestore, onRestored, onClose,
}: { documentId: string; beforeRestore: () => Promise<boolean>; onRestored: (document: DocumentDetail) => void; onClose: () => void }) {
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");

  useEffect(() => {
    api<VersionSummary[]>(`/api/documents/${documentId}/versions`).then(
      (list) => { setVersions(list); setSelected(list[0]?.id ?? null); },
      (e) => setError(errorMessage(e)),
    );
  }, [documentId]);

  useEffect(() => {
    if (!selected) return;
    api<{ content: JSONContent }>(`/api/documents/${documentId}/versions/${selected}`).then(
      // Rendered through the document schema, so only known nodes and marks are output.
      ({ content }) => setPreviewHtml(generateHTML(content, documentExtensions)),
      (e) => setError(errorMessage(e)),
    );
  }, [documentId, selected]);

  async function restore() {
    if (!selected) return;
    setRestoring(true);
    try {
      if (!(await beforeRestore())) throw new Error("Your latest changes aren't saved yet. Resolve that first, then restore.");
      await api(`/api/documents/${documentId}/versions/${selected}`, { method: "POST" });
      onRestored(await api<DocumentDetail>(`/api/documents/${documentId}`));
      toast("Version restored. The text it replaced is saved in history.");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setRestoring(false);
    }
  }

  return (
    <Modal title="Version history" onClose={onClose} wide>
      {error && <p role="alert" className="mb-3 text-sm text-[var(--danger)]">{error}</p>}
      {versions?.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          No earlier versions yet. Secure Docs keeps a version whenever someone else takes over editing, and at most every 5 minutes while one person writes.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-[14rem_1fr]">
          <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
            {versions?.map((version) => (
              <li key={version.id}>
                <button
                  onClick={() => setSelected(version.id)}
                  aria-current={selected === version.id}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm ${selected === version.id ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--hover)]"}`}
                >
                  <span className="block font-medium">{new Date(version.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
                  <span className="block text-xs text-[var(--muted)]">{version.authorName} · {timeAgo(version.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex min-h-0 flex-col">
            <div className="max-h-[55vh] overflow-y-auto rounded-lg border border-[var(--line)] bg-[var(--paper)] p-5">
              <div className="doc-prose !min-h-0" dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button className="btn" onClick={onClose}>Cancel</button>
              <button className="btn btn-primary" onClick={restore} disabled={!selected || restoring}>
                {restoring ? "Restoring…" : "Restore this version"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
