"use client";

import { Upload } from "lucide-react";
import { useRef, useState } from "react";
import {
  ACCEPTED_EXTENSIONS,
  DOCUMENT_FILE_EXTENSIONS,
  MAX_DOCUMENT_FILE_BYTES,
  MAX_DOCUMENT_FILE_LABEL,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
} from "@/lib/upload-limits";
import { toast } from "./toast";

export const ACCEPT_HINT = `${ACCEPTED_EXTENSIONS.join(", ")} · up to ${MAX_UPLOAD_LABEL}`;
export const DOCUMENT_FILE_HINT = `${DOCUMENT_FILE_EXTENSIONS.join(", ")} · up to ${MAX_DOCUMENT_FILE_LABEL}`;

/** Checks the file in the browser first so the common mistakes fail instantly. */
export function precheckFile(
  file: File,
  extensions: readonly string[] = ACCEPTED_EXTENSIONS,
  maxBytes = MAX_UPLOAD_BYTES,
  maxLabel = MAX_UPLOAD_LABEL,
): string | null {
  const extension = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")).toLowerCase() : "";
  if (!extensions.includes(extension)) return `Supported formats: ${extensions.join(", ")}.`;
  if (file.size > maxBytes) return `Files can be up to ${maxLabel}.`;
  if (file.size === 0) return `"${file.name}" is empty.`;
  return null;
}

export function UploadButton({
  label,
  onFile,
  className = "btn",
  extensions = ACCEPTED_EXTENSIONS,
  maxBytes = MAX_UPLOAD_BYTES,
  maxLabel = MAX_UPLOAD_LABEL,
  busyLabel = "Uploading…",
}: {
  label: string;
  onFile: (file: File) => Promise<void>;
  className?: string;
  extensions?: readonly string[];
  maxBytes?: number;
  maxLabel?: string;
  busyLabel?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    const problem = precheckFile(file, extensions, maxBytes, maxLabel);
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
      <button
        className={className}
        onClick={() => input.current?.click()}
        disabled={busy}
        title={`Supports ${extensions.join(", ")} · up to ${maxLabel}`}
      >
        <Upload size={16} aria-hidden /> {busy ? busyLabel : label}
      </button>
      <input ref={input} type="file" hidden accept={extensions.join(",")} onChange={(e) => handle(e.target.files?.[0])} />
    </>
  );
}

export { DOCUMENT_FILE_EXTENSIONS, MAX_DOCUMENT_FILE_BYTES, MAX_DOCUMENT_FILE_LABEL };
