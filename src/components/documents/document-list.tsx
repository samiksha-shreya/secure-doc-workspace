"use client";

import { Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { toast } from "@/components/ui/toast";
import {
  DOCUMENT_FILE_EXTENSIONS,
  DOCUMENT_FILE_HINT,
  MAX_DOCUMENT_FILE_BYTES,
  MAX_DOCUMENT_FILE_LABEL,
  precheckFile,
  UploadButton,
} from "@/components/ui/upload-button";
import { api, errorMessage } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import type { Account, DocumentSummary } from "@/lib/types";
import { DocumentCard, FilterTabs } from "./document-card";

type Filter = "all" | "owned" | "shared" | "trash";
type TypeFilter = "all" | "pdf" | "csv" | "txt" | "rich";

export function DocumentList({
  documents: initial,
  trashedDocuments: initialTrash = [],
  user,
}: {
  documents: DocumentSummary[];
  trashedDocuments?: DocumentSummary[];
  user?: Account;
}) {
  const router = useRouter();
  const [documents, setDocuments] = useState(initial);
  const [trashed, setTrashed] = useState(initialTrash);
  const [filter, setFilter] = useState<Filter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [dragging, setDragging] = useState(false);

  const canCreate = !user || user.accountRole !== "viewer";
  const owned = documents.filter((d) => d.owner.id === user?.id || d.role === "owner");
  const shared = documents.filter((d) => d.owner.id !== user?.id && d.role !== "owner");

  const sourceList = filter === "owned" ? owned : filter === "shared" ? shared : filter === "trash" ? trashed : documents;
  const visible = sourceList
    .filter((d) => {
      if (typeFilter === "all") return true;
      if (typeFilter === "rich") return d.kind !== "file";
      return d.kind === "file" && d.fileType === typeFilter;
    })
    .filter((d) => `${d.title} ${d.filename ?? ""} ${d.excerpt} ${d.owner.name}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function createDocument() {
    setCreating(true);
    try {
      const { id } = await api<{ id: string }>("/api/documents", { method: "POST" });
      router.push(`/documents/${id}`);
    } catch (error) {
      toast(errorMessage(error), "error");
      setCreating(false);
    }
  }

  async function uploadDocumentFile(file: File) {
    const form = new FormData();
    form.append("file", file);
    try {
      const { id } = await api<{ id: string }>("/api/documents/upload", { method: "POST", body: form });
      toast(`Uploaded "${file.name}".`);
      router.push(`/documents/${id}`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function importFile(file: File) {
    const form = new FormData();
    form.append("file", file);
    try {
      const { id, warnings } = await api<{ id: string; warnings: string[] }>("/api/import", { method: "POST", body: form });
      toast(`Imported "${file.name}".${warnings.length ? ` ${warnings.join(" ")}` : ""}`);
      router.push(`/documents/${id}`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function deleteDocument(document: DocumentSummary) {
    if (!confirm(`Move "${document.title}" to trash? It will be permanently deleted after 7 days.`)) return;
    try {
      await api(`/api/documents/${document.id}`, { method: "DELETE" });
      setDocuments((current) => current.filter((d) => d.id !== document.id));
      setTrashed((current) => [
        { ...document, deletedAt: new Date().toISOString(), deletedByName: user?.name ?? "You" },
        ...current,
      ]);
      toast(`Moved "${document.title}" to trash.`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function restoreFromTrash(document: DocumentSummary) {
    try {
      await api(`/api/documents/${document.id}/restore`, { method: "POST" });
      setTrashed((current) => current.filter((d) => d.id !== document.id));
      setDocuments((current) => [{ ...document, deletedAt: null, deletedByName: null, purgeAfter: null }, ...current]);
      toast(`Restored "${document.title}".`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function purgeForever(document: DocumentSummary) {
    if (!confirm(`Permanently delete "${document.title}" and all its versions? This cannot be undone.`)) return;
    try {
      await api(`/api/documents/${document.id}/purge`, { method: "DELETE" });
      setTrashed((current) => current.filter((d) => d.id !== document.id));
      toast(`Permanently deleted "${document.title}".`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!canCreate) {
      toast("Viewers cannot upload or create documents.", "error");
      return;
    }
    const file = event.dataTransfer.files[0];
    if (!file) return;
    const ext = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")).toLowerCase() : "";
    if (DOCUMENT_FILE_EXTENSIONS.includes(ext as (typeof DOCUMENT_FILE_EXTENSIONS)[number])) {
      const problem = precheckFile(file, DOCUMENT_FILE_EXTENSIONS, MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL);
      if (problem) toast(problem, "error");
      else void uploadDocumentFile(file);
      return;
    }
    const problem = precheckFile(file);
    if (problem) toast(problem, "error");
    else void importFile(file);
  }

  const tabs: [Filter, string, number][] = [
    ["all", "All", documents.length],
    ["owned", "Owned by me", owned.length],
    ["shared", "Shared with me", shared.length],
    ["trash", "Trash", trashed.length],
  ];

  return (
    <main
      className="mx-auto max-w-6xl px-4 pb-24 pt-8"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={onDrop}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl font-semibold tracking-tight">Documents</h1>
          {user && (
            <p className="mt-1 text-xs text-[var(--muted)]">
              Signed in as {user.name} (<span className="capitalize">{user.accountRole}</span>)
            </p>
          )}
        </div>
        {canCreate && (
          <div className="flex flex-wrap gap-2">
            <UploadButton
              label="Upload file"
              busyLabel="Uploading…"
              extensions={DOCUMENT_FILE_EXTENSIONS}
              maxBytes={MAX_DOCUMENT_FILE_BYTES}
              maxLabel={MAX_DOCUMENT_FILE_LABEL}
              onFile={uploadDocumentFile}
              className="btn btn-primary"
            />
            <UploadButton label="Import to editor" busyLabel="Importing…" onFile={importFile} />
            <button className="btn" onClick={createDocument} disabled={creating}>
              <Plus size={16} aria-hidden /> {creating ? "Creating…" : "New document"}
            </button>
          </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <FilterTabs tabs={tabs} value={filter} onChange={setFilter} />
          <label className="flex items-center gap-1.5 text-sm">
            <span className="text-[var(--muted)]">Type:</span>
            <select
              aria-label="Filter by file type"
              className="input py-1 text-sm"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            >
              <option value="all">All types</option>
              <option value="pdf">PDF</option>
              <option value="csv">CSV</option>
              <option value="txt">TXT</option>
              <option value="rich">Rich doc</option>
            </select>
          </label>
        </div>
        <label className="relative w-full sm:w-64">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" aria-hidden />
          <span className="sr-only">Search documents</span>
          <input className="input rounded-full pl-9" placeholder="Search by filename or title" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      {visible.length === 0 ? (
        <EmptyState filter={filter} searching={query.trim() !== "" || typeFilter !== "all"} canCreate={canCreate} />
      ) : filter === "trash" ? (
        <ul className="mt-7 divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--sheet)]">
          {visible.map((doc) => {
            const canManageTrash = user?.accountRole === "admin" || (user?.accountRole !== "viewer" && doc.owner.id === user?.id);
            return (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="truncate font-medium">{doc.title}</p>
                  <p className="text-xs text-[var(--muted)]" suppressHydrationWarning>
                    Deleted by {doc.deletedByName ?? "Owner"} · {doc.deletedAt ? timeAgo(doc.deletedAt) : "recently"}
                    {doc.purgeAfter ? ` · Auto-purges ${new Date(doc.purgeAfter).toLocaleDateString()}` : ""}
                  </p>
                </div>
                {canManageTrash ? (
                  <div className="flex items-center gap-2">
                    <Link href={`/documents/${doc.id}`} className="btn py-1 text-xs">View</Link>
                    <button onClick={() => restoreFromTrash(doc)} className="btn py-1 text-xs">
                      <RotateCcw size={13} aria-hidden /> Restore
                    </button>
                    <button onClick={() => purgeForever(doc)} className="btn py-1 text-xs text-[var(--danger)]">
                      <Trash2 size={13} aria-hidden /> Delete forever
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-[var(--muted)]">In trash (content hidden)</span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <ul key={`${filter}:${typeFilter}`} className="mt-7 grid grid-cols-2 gap-x-5 gap-y-8 md:grid-cols-3 lg:grid-cols-4">
          {visible.map((document, index) => (
            <DocumentCard
              key={document.id}
              document={document}
              index={index}
              action={<Link href={`/documents/${document.id}`} className="absolute inset-0 rounded-xl" aria-label={`Open ${document.title}`} />}
              menu={((document.role === "owner" && canCreate) || user?.accountRole === "admin") && (
                <button
                  onClick={() => deleteDocument(document)}
                  className="relative z-10 rounded p-0.5 text-[var(--muted)] opacity-0 hover:text-[var(--danger)] focus:opacity-100 group-hover:opacity-100 max-md:opacity-100"
                  aria-label={`Delete ${document.title}`}
                >
                  <Trash2 size={15} />
                </button>
              )}
            />
          ))}
        </ul>
      )}

      {dragging && canCreate && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[var(--accent)]/15 p-6">
          <div className="rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[var(--sheet)] px-10 py-8 text-center shadow-xl">
            <p className="font-medium">Drop to upload a file</p>
            <p className="mt-1 text-sm text-[var(--muted)]">{DOCUMENT_FILE_HINT}</p>
          </div>
        </div>
      )}
    </main>
  );
}

function EmptyState({ filter, searching, canCreate }: { filter: Filter; searching: boolean; canCreate: boolean }) {
  const message = searching
    ? "No documents match your search or file type filter."
    : filter === "trash"
      ? "Trash is empty."
      : filter === "shared"
        ? "Nothing has been shared with you yet. When someone shares a document, it appears here."
        : canCreate
          ? "You don't have any documents yet. Upload a PDF, CSV, or TXT file or create a document to get started."
          : "No documents are available to you yet.";
  return <p className="mt-16 text-center text-[var(--muted)]">{message}</p>;
}
