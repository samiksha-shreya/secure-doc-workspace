"use client";

import { Clock, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { formatBytes } from "@/lib/format";

export interface PublicShareDocument {
  title: string;
  kind: "rich" | "file";
  fileType?: "pdf" | "csv" | "txt";
  filename?: string;
  size?: number;
  ownerName: string;
  updatedAt: string;
  expiresAt: string;
  html?: string;
  textContent?: string;
}

export function PublicShareViewer({
  token,
  initial,
}: {
  token: string;
  initial: PublicShareDocument | null;
}) {
  const [doc, setDoc] = useState<PublicShareDocument | null>(initial);
  const [expired, setExpired] = useState(!initial);

  useEffect(() => {
    if (!doc) return;

    const checkExpiry = async () => {
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" });
        if (!res.ok) {
          setDoc(null);
          setExpired(true);
        }
      } catch {
        // Keep current state on transient network glitch; next poll checks again.
      }
    };

    const interval = setInterval(checkExpiry, 3000);
    const msLeft = Math.max(0, new Date(doc.expiresAt).getTime() - Date.now());
    const timer = setTimeout(() => {
      setDoc(null);
      setExpired(true);
    }, msLeft + 200);

    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [doc, token]);

  if (expired || !doc) {
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hover)] text-[var(--muted)]">
          <Lock size={22} aria-hidden />
        </div>
        <h1 className="mt-4 text-2xl font-semibold">Link expired</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          This temporary view-only link has expired or been revoked by its owner. Ask them for a new link if you still need access.
        </p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--paper)]">
      <header className="border-b border-[var(--line)] bg-[var(--sheet)] px-4 py-3">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">View-only shared link</p>
            <h1 className="text-lg font-semibold">{doc.title}</h1>
          </div>
          <div className="flex items-center gap-3 text-xs text-[var(--muted)]">
            <span>Shared by {doc.ownerName}</span>
            {doc.size !== undefined && <span>{formatBytes(doc.size)}</span>}
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--hover)] px-2.5 py-1">
              <Clock size={12} aria-hidden />
              <span suppressHydrationWarning>Expires {new Date(doc.expiresAt).toLocaleString()}</span>
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--sheet)] p-6">
          {doc.kind === "file" ? (
            doc.fileType === "pdf" ? (
              <iframe
                title={doc.title}
                src={`/api/share/${encodeURIComponent(token)}/file`}
                className="h-[75vh] w-full rounded-lg border border-[var(--line)] bg-white"
              />
            ) : doc.fileType === "csv" && doc.textContent !== undefined ? (
              <div className="max-h-[75vh] overflow-auto rounded-lg border border-[var(--line)]">
                <table className="w-full border-collapse text-left text-sm">
                  <tbody>
                    {doc.textContent.trim().split(/\r?\n/).slice(0, 100).map((line, r) => (
                      <tr key={r} className={r === 0 ? "bg-[var(--hover)] font-semibold" : "border-t border-[var(--line)]"}>
                        {line.split(",").map((cell, c) => (
                          <td key={c} className="px-3 py-1.5 whitespace-nowrap">{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <pre className="max-h-[75vh] overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--paper)] p-4 font-mono text-sm">
                {doc.textContent ?? ""}
              </pre>
            )
          ) : (
            <div className="doc-prose" dangerouslySetInnerHTML={{ __html: doc.html ?? "" }} />
          )}
        </div>
      </main>
    </div>
  );
}
