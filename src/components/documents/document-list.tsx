"use client";

import { Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { toast } from "@/components/ui/toast";
import { ACCEPT_HINT, precheckFile, UploadButton } from "@/components/ui/upload-button";
import { api, errorMessage } from "@/lib/api";
import type { DocumentSummary } from "@/lib/types";
import { DocumentCard, FilterTabs } from "./document-card";

type Filter = "all" | "owned" | "shared";

export function DocumentList({ documents: initial }: { documents: DocumentSummary[] }) {
  const router = useRouter();
  const [documents, setDocuments] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [dragging, setDragging] = useState(false);

  const owned = documents.filter((d) => d.role === "owner");
  const shared = documents.filter((d) => d.role !== "owner");
  const visible = (filter === "owned" ? owned : filter === "shared" ? shared : documents).filter((d) =>
    `${d.title} ${d.excerpt} ${d.owner.name}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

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
    if (!confirm(`Delete "${document.title}" for everyone? This can't be undone.`)) return;
    try {
      await api(`/api/documents/${document.id}`, { method: "DELETE" });
      setDocuments((current) => current.filter((d) => d.id !== document.id));
      toast(`Deleted "${document.title}".`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (!file) return;
    const problem = precheckFile(file);
    if (problem) toast(problem, "error");
    else void importFile(file);
  }

  const tabs: [Filter, string, number][] = [
    ["all", "All", documents.length],
    ["owned", "Owned by me", owned.length],
    ["shared", "Shared with me", shared.length],
  ];

  return (
    <main
      className="mx-auto max-w-6xl px-4 pb-24 pt-8"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={onDrop}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-4xl font-semibold tracking-tight">Documents</h1>
        <div className="flex gap-2">
          <UploadButton label="Import file" onFile={importFile} />
          <button className="btn btn-primary" onClick={createDocument} disabled={creating}>
            <Plus size={16} aria-hidden /> {creating ? "Creating…" : "New document"}
          </button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <FilterTabs tabs={tabs} value={filter} onChange={setFilter} />
        <label className="relative w-full sm:w-64">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" aria-hidden />
          <span className="sr-only">Search documents</span>
          <input className="input rounded-full pl-9" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      {visible.length === 0 ? (
        <EmptyState filter={filter} searching={query.trim() !== ""} />
      ) : (
        <ul key={filter} className="mt-7 grid grid-cols-2 gap-x-5 gap-y-8 md:grid-cols-3 lg:grid-cols-4">
          {visible.map((document, index) => (
            <DocumentCard
              key={document.id}
              document={document}
              index={index}
              action={<Link href={`/documents/${document.id}`} className="absolute inset-0 rounded-xl" aria-label={`Open ${document.title}`} />}
              menu={document.role === "owner" && (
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

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[var(--accent)]/15 p-6">
          <div className="rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[var(--sheet)] px-10 py-8 text-center shadow-xl">
            <p className="font-medium">Drop to create a document</p>
            <p className="mt-1 text-sm text-[var(--muted)]">{ACCEPT_HINT}</p>
          </div>
        </div>
      )}
    </main>
  );
}

function EmptyState({ filter, searching }: { filter: Filter; searching: boolean }) {
  const message = searching
    ? "No documents match your search."
    : filter === "shared"
      ? "Nothing has been shared with you yet. When someone shares a document, it appears here."
      : "You don't have any documents yet. Create one or import a file to get started.";
  return <p className="mt-16 text-center text-[var(--muted)]">{message}</p>;
}
