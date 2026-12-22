"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

export function Modal({
  title, onClose, children, wide = false,
}: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? "max-w-4xl" : "max-w-lg"} rounded-2xl bg-[var(--sheet)] p-0 text-[var(--ink)] shadow-2xl backdrop:bg-black/30`}
    >
      <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
        <h2 className="font-semibold">{title}</h2>
        <button onClick={onClose} className="rounded-md p-1 hover:bg-[var(--hover)]" aria-label="Close"><X size={18} /></button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}
