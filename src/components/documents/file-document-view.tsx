"use client";

import { ArrowLeft, Download, FileSpreadsheet, FileText, History, Share2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ShareDialog } from "@/components/editor/share-dialog";
import { AccountMenu } from "@/components/layout/app-header";
import { toast } from "@/components/ui/toast";
import {
  DOCUMENT_FILE_EXTENSIONS,
  MAX_DOCUMENT_FILE_BYTES,
  MAX_DOCUMENT_FILE_LABEL,
  UploadButton,
} from "@/components/ui/upload-button";
import { api, errorMessage } from "@/lib/api";
import { formatBytes, ROLE_LABEL, timeAgo } from "@/lib/format";
import type { Account, DocumentDetail, FileVersionSummary } from "@/lib/types";

export function FileDocumentView({
  initial,
  initialVersions,
  user,
}: {
  initial: DocumentDetail;
  initialVersions: FileVersionSummary[];
  user: Account;
}) {
  const router = useRouter();
  const [doc, setDoc] = useState(initial);
  const [versions, setVersions] = useState(initialVersions);
  const [title, setTitle] = useState(initial.title);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const canEdit = user.accountRole !== "viewer" && (doc.role === "owner" || doc.role === "editor");
  const canManage = (user.accountRole !== "viewer" && doc.role === "owner") || user.accountRole === "admin";

  useEffect(() => {
    if (doc.fileType === "txt" || doc.fileType === "csv") {
      fetch(`/api/documents/${doc.id}/download?inline=1`)
        .then((res) => (res.ok ? res.text() : Promise.reject(new Error("Preview unavailable"))))
        .then((text) => setTextPreview(text.slice(0, 50_000)))
        .catch(() => setTextPreview(null));
    }
  }, [doc.id, doc.fileType, doc.currentVersionNumber]);

  async function saveTitle() {
    const clean = title.trim();
    if (!clean || clean === doc.title) {
      setTitle(doc.title);
      return;
    }
    try {
      await api(`/api/documents/${doc.id}`, { method: "PATCH", json: { title: clean } });
      setDoc((cur) => ({ ...cur, title: clean }));
      toast("Document renamed.");
    } catch (error) {
      setTitle(doc.title);
      toast(errorMessage(error), "error");
    }
  }

  async function uploadNewVersion(file: File) {
    const form = new FormData();
    form.append("file", file);
    try {
      const created = await api<{ id: string; number: number; filename: string; fileType: "pdf" | "csv" | "txt"; mimeType: string; size: number }>(
        `/api/documents/${doc.id}/file-versions`,
        { method: "POST", body: form },
      );
      const updatedVersions = await api<FileVersionSummary[]>(`/api/documents/${doc.id}/file-versions`);
      setVersions(updatedVersions);
      setDoc((cur) => ({
        ...cur,
        filename: created.filename,
        fileType: created.fileType,
        mimeType: created.mimeType,
        size: created.size,
        currentVersionNumber: created.number,
        updatedAt: new Date().toISOString(),
        updatedByName: user.name,
      }));
      toast(`Uploaded version ${created.number}.`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function moveToTrash() {
    if (!confirm(`Move "${doc.title}" to trash?`)) return;
    try {
      await api(`/api/documents/${doc.id}`, { method: "DELETE" });
      toast(`Moved "${doc.title}" to trash.`);
      router.push("/documents");
      router.refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function restoreFromTrash() {
    try {
      await api(`/api/documents/${doc.id}/restore`, { method: "POST" });
      setDoc((cur) => ({ ...cur, deletedAt: null, deletedByName: null, purgeAfter: null }));
      toast(`Restored "${doc.title}".`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function purgeForever() {
    if (!confirm(`Permanently delete "${doc.title}"? This cannot be undone.`)) return;
    try {
      await api(`/api/documents/${doc.id}/purge`, { method: "DELETE" });
      toast(`Permanently deleted "${doc.title}".`);
      router.push("/documents");
      router.refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  return (
    <div className="min-h-screen bg-[var(--paper)]">
      {doc.deletedAt && (
        <div className="border-b border-[var(--line)] bg-amber-50 px-4 py-2.5 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <span>
              In Trash · deleted by {doc.deletedByName ?? "Owner"} · {timeAgo(doc.deletedAt)}
            </span>
            {canManage && (
              <div className="flex gap-2">
                <button className="btn py-1 text-xs" onClick={restoreFromTrash}>Restore</button>
                <button className="btn py-1 text-xs text-[var(--danger)]" onClick={purgeForever}>Delete forever</button>
              </div>
            )}
          </div>
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--paper)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Link href="/documents" className="btn px-2.5" aria-label="Back to documents">
            <ArrowLeft size={16} aria-hidden />
          </Link>
          {canEdit ? (
            <input
              aria-label="Document title"
              className="min-w-0 flex-1 bg-transparent text-lg font-semibold focus:outline-none"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
            />
          ) : (
            <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{doc.title}</h1>
          )}
          <span className="rounded-full bg-[var(--hover)] px-2.5 py-0.5 text-xs font-medium uppercase">
            {doc.fileType ?? "FILE"} · v{doc.currentVersionNumber ?? 1}
          </span>
          <a href={`/api/documents/${doc.id}/download`} className="btn">
            <Download size={15} aria-hidden /> Download
          </a>
          {canManage && (
            <>
              <button className="btn" onClick={() => setSharing(true)}>
                <Share2 size={15} aria-hidden /> Share
              </button>
              <button className="btn text-[var(--danger)]" onClick={moveToTrash}>
                <Trash2 size={15} aria-hidden /> Trash
              </button>
            </>
          )}
          <AccountMenu user={user} />
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[1fr_340px]">
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--sheet)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-4 text-sm text-[var(--muted)]">
            <div className="flex items-center gap-2">
              {doc.fileType === "csv" ? <FileSpreadsheet size={18} /> : <FileText size={18} />}
              <span className="font-medium text-[var(--ink)]">{doc.filename ?? doc.title}</span>
              {doc.size !== undefined && <span>({formatBytes(doc.size)})</span>}
            </div>
            <div>
              Owner: <span className="text-[var(--ink)]">{doc.owner.name}</span> · Access:{" "}
              <span className="text-[var(--ink)]">{ROLE_LABEL[doc.role]}</span>
            </div>
          </div>

          <div className="mt-4">
            {doc.fileType === "pdf" ? (
              <iframe
                title={doc.title}
                src={`/api/documents/${doc.id}/download?inline=1`}
                className="h-[68vh] w-full rounded-lg border border-[var(--line)] bg-white"
              />
            ) : doc.fileType === "csv" && textPreview !== null ? (
              <CsvPreview text={textPreview} />
            ) : textPreview !== null ? (
              <pre className="max-h-[68vh] overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--paper)] p-4 font-mono text-sm">
                {textPreview}
              </pre>
            ) : (
              <p className="py-12 text-center text-sm text-[var(--muted)]">
                Loading preview… or use the Download button above.
              </p>
            )}
          </div>
        </section>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--sheet)] p-5">
            <h2 className="text-sm font-semibold">Metadata</h2>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">Type</dt>
                <dd className="font-medium uppercase">{doc.fileType}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">Size</dt>
                <dd>{doc.size !== undefined ? formatBytes(doc.size) : "—"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">Created</dt>
                <dd suppressHydrationWarning>{timeAgo(doc.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">Updated</dt>
                <dd suppressHydrationWarning>{timeAgo(doc.updatedAt)} by {doc.updatedByName}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--sheet)] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <History size={16} aria-hidden /> Version history
              </h2>
              {canEdit && (
                <UploadButton
                  label="New version"
                  busyLabel="Uploading…"
                  extensions={DOCUMENT_FILE_EXTENSIONS}
                  maxBytes={MAX_DOCUMENT_FILE_BYTES}
                  maxLabel={MAX_DOCUMENT_FILE_LABEL}
                  onFile={uploadNewVersion}
                  className="btn btn-primary py-1 text-xs"
                />
              )}
            </div>
            <ul className="mt-3 divide-y divide-[var(--line)]">
              {versions.map((ver) => (
                <li key={ver.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">v{ver.number} · {ver.filename}</p>
                    <p className="truncate text-xs text-[var(--muted)]" suppressHydrationWarning>
                      {ver.uploadedBy.name} · {formatBytes(ver.size)} · {timeAgo(ver.createdAt)}
                    </p>
                  </div>
                  <a
                    href={`/api/documents/${doc.id}/file-versions/${ver.id}`}
                    className="btn px-2 py-1 text-xs"
                    aria-label={`Download version ${ver.number}`}
                  >
                    <Download size={13} aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </main>

      {sharing && <ShareDialog documentId={doc.id} title={doc.title} role={doc.role} user={user} onClose={() => setSharing(false)} />}
    </div>
  );
}

function CsvPreview({ text }: { text: string }) {
  const rows = text.trim().split(/\r?\n/).slice(0, 100).map((line) => line.split(","));
  return (
    <div className="max-h-[68vh] overflow-auto rounded-lg border border-[var(--line)]">
      <table className="w-full border-collapse text-left text-sm">
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r} className={r === 0 ? "bg-[var(--hover)] font-semibold" : "border-t border-[var(--line)]"}>
              {cells.map((cell, c) => (
                <td key={c} className="px-3 py-1.5 whitespace-nowrap">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
