"use client";

import { Upload } from "lucide-react";
import { useRef, useState } from "react";
import { ACCEPTED_EXTENSIONS, MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/lib/upload-limits";
import { toast } from "./toast";

export const ACCEPT_HINT = `${ACCEPTED_EXTENSIONS.join(", ")} · up to ${MAX_UPLOAD_LABEL}`;

/** Checks the file in the browser first so the common mistakes fail instantly. */
export function precheckFile(file: File): string | null {
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!ACCEPTED_EXTENSIONS.includes(extension)) return `Secure Docs can import ${ACCEPTED_EXTENSIONS.join(", ")} files.`;
  if (file.size > MAX_UPLOAD_BYTES) return `Files can be up to ${MAX_UPLOAD_LABEL}.`;
  if (file.size === 0) return `"${file.name}" is empty.`;
  return null;
}

export function UploadButton({
  label, onFile, className = "btn",
}: { label: string; onFile: (file: File) => Promise<void>; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    const problem = precheckFile(file);
    if (problem) return toast(problem, "error");
    setBusy(true);
    try {
      await onFile(file);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <>
      <button className={className} onClick={() => input.current?.click()} disabled={busy} title={`Supports ${ACCEPT_HINT}`}>
        <Upload size={16} aria-hidden /> {busy ? "Importing…" : label}
      </button>
      <input ref={input} type="file" hidden accept={ACCEPTED_EXTENSIONS.join(",")} onChange={(e) => handle(e.target.files?.[0])} />
    </>
  );
}
