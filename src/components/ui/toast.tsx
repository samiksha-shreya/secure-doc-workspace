"use client";

import { useEffect, useState } from "react";

type Kind = "info" | "error";
interface Toast { id: number; message: string; kind: Kind }

let nextId = 1;
export function toast(message: string, kind: Kind = "info") {
  window.dispatchEvent(new CustomEvent("inkwell:toast", { detail: { id: nextId++, message, kind } }));
}

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    const onToast = (event: Event) => {
      const next = (event as CustomEvent<Toast>).detail;
      setToasts((current) => [...current.slice(-2), next]);
      setTimeout(() => setToasts((current) => current.filter((t) => t.id !== next.id)), 5000);
    };
    window.addEventListener("inkwell:toast", onToast);
    return () => window.removeEventListener("inkwell:toast", onToast);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 print:hidden" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === "error" ? "alert" : "status"}
          className={`pointer-events-auto max-w-md rounded-lg px-4 py-2.5 text-sm shadow-lg ${
            t.kind === "error" ? "bg-[var(--danger)] text-[var(--paper)]" : "bg-[var(--ink)] text-[var(--paper)]"
          }`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
