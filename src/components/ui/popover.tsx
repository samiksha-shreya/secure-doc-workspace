"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

function keepOnScreen(panel: HTMLElement | null) {
  const overflow = panel ? panel.getBoundingClientRect().right - (document.documentElement.clientWidth - 8) : 0;
  if (panel && overflow > 0) panel.style.transform = `translateX(${-overflow}px)`;
}

/** A button that opens a small panel. Closes on Escape, on an outside click, or when `close` is called. */
export function Popover({
  label, trigger, buttonClass, panelClass = "", children,
}: {
  label: string;
  trigger: ReactNode;
  buttonClass: string;
  panelClass?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: MouseEvent | KeyboardEvent) => {
      const outside = event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node);
      if (outside) setOpen(false);
    };
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("mousedown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button type="button" className={`${open ? "" : "tip"} ${buttonClass}`} aria-label={label} data-tip={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        {trigger}
      </button>
      {open && (
        <div ref={keepOnScreen} className={`absolute left-0 top-full z-30 mt-1.5 rounded-xl border border-[var(--line)] bg-[var(--sheet)] p-2 shadow-xl ${panelClass}`}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
