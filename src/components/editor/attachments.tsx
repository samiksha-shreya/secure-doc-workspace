"use client";

import { FileText, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import type { Attachment } from "@/lib/types";
import { MAX_FILE_LABEL } from "@/lib/upload-limits";

const size = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function Attachments({
  items, editable, onAdd, onRemoved,
}: {
  items: Attachment[];
  editable: boolean;
  onAdd: (files: File[]) => Promise<void>;
  onRemoved: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!editable && items.length === 0) return null;

  async function remove(item: Attachment) {
    if (!confirm(`Remove "${item.name}" for everyone? This can't be undone.`)) return;
    try {
      await api(item.url, { method: "DELETE" });
      onRemoved(item.id);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  return (
    <section aria-label="Attachments" className="mt-6 print:hidden">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">Attachments{items.length > 0 && ` (${items.length})`}</h2>
        {editable && (
          <>
            <button className="btn btn-ghost" disabled={busy} onClick={() => input.current?.click()}>
              <Paperclip size={15} aria-hidden /> {busy ? "Attaching…" : "Attach a file"}
            </button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              aria-label="Attach a file"
              onChange={async (event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                setBusy(true);
                await onAdd(files);
                setBusy(false);
              }}
            />
          </>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Any type of file, up to {MAX_FILE_LABEL}. Everyone with access can download it.</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex max-w-full items-center rounded-lg border border-[var(--line)] bg-[var(--sheet)] text-sm">
              <a href={item.url} className="flex min-w-0 items-center gap-2 px-3 py-2 hover:underline" download>
                <FileText size={16} className="shrink-0 text-[var(--accent)]" aria-hidden />
                <span className="truncate">{item.name}</span>
                <span className="shrink-0 text-xs text-[var(--muted)]">{size(item.size)}</span>
              </a>
              {editable && (
                <button onClick={() => remove(item)} aria-label={`Remove ${item.name}`} className="p-2 text-[var(--muted)] hover:text-[var(--danger)]">
                  <X size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
