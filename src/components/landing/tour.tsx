"use client";

import { Eye, FileText, Lock, Pencil } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";

const MAYA = { id: "maya", name: "Maya Lind", username: "maya", color: "#8b2f5c" };

const VERSIONS = [
  { when: "Monday 09:12", who: "You", text: "We are writing to inform you that the library will be closed." },
  { when: "Monday 09:40", who: "You", text: "The library will be closed next week for repairs." },
  { when: "Monday 11:05", who: "Maya", text: "The library is closed next week while we fix the roof." },
  { when: "Tuesday 08:30", who: "Maya", text: "The library is closed next week while we fix the roof. Books due then are due on the 30th instead." },
  { when: "Tuesday 08:52", who: "You", text: "We're fixing the roof, so the library is closed from 12 to 18 May. Anything due that week is now due on the 30th." },
];

/** Drag through a paragraph's history. It plays once by itself when it scrolls into view. */
export function HistoryDemo() {
  const [index, setIndex] = useState(0);
  const touched = useRef(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      VERSIONS.forEach((_, step) => timers.push(setTimeout(() => { if (!touched.current) setIndex(step); }, 500 + step * 1100)));
    }, { threshold: 0.6 });
    if (ref.current) observer.observe(ref.current);
    return () => { observer.disconnect(); timers.forEach(clearTimeout); };
  }, []);

  const version = VERSIONS[index];
  const before = new Set((VERSIONS[index - 1]?.text ?? version.text).split(" "));
  return (
    <div ref={ref} className="reveal grid items-center gap-8 rounded-2xl bg-[var(--hover)] p-6 sm:p-10 lg:grid-cols-[1fr_1.5fr]">
      <div>
        <h3 className="font-serif text-3xl font-semibold tracking-tight">Every draft is still there.</h3>
        <label className="mt-7 block text-sm font-medium" htmlFor="history">{version.when} <span className="font-normal text-[var(--muted)]">by {version.who}</span></label>
        <input
          id="history" type="range" min={0} max={VERSIONS.length - 1} value={index}
          aria-valuetext={`${version.when} by ${version.who}`}
          onChange={(e) => { touched.current = true; setIndex(Number(e.target.value)); }}
          className="mt-3 w-full accent-[var(--accent)]"
        />
      </div>
      <p className="min-h-[12.5rem] rounded-lg bg-[var(--sheet)] p-7 font-serif text-xl leading-relaxed shadow-[0_10px_30px_var(--shadow)] sm:min-h-[11rem]">
        {version.text.split(" ").map((word, position) => (
          <span key={`${index}-${position}`}><span className={before.has(word) ? "" : "new-word"}>{word}</span> </span>
        ))}
      </p>
    </div>
  );
}

const ROLES = [
  { id: "editor", label: "Can edit", icon: Pencil, result: "Maya can write here." },
  { id: "viewer", label: "Can view", icon: Eye, result: "Maya can read, not change." },
  { id: "none", label: "No access", icon: Lock, result: "For Maya, this page doesn't exist." },
] as const;

/** Change someone's access and see what they see. */
export function AccessDemo() {
  const [role, setRole] = useState<(typeof ROLES)[number]["id"]>("editor");
  return (
    <Panel title="You decide who gets in.">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar user={MAYA} size={30} />
        <div role="radiogroup" aria-label="Maya's access" className="flex gap-1 rounded-full bg-[var(--hover)] p-1">
          {ROLES.map(({ id, label }) => (
            <button
              key={id} role="radio" aria-checked={role === id} onClick={() => setRole(id)}
              className="rounded-full px-3 py-1 text-sm text-[var(--muted)] transition-colors aria-checked:bg-[var(--sheet)] aria-checked:font-medium aria-checked:text-[var(--ink)] aria-checked:shadow-sm"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="access-page mt-6" data-role={role}>
        <span className="line w-1/2" /><span className="line w-11/12" /><span className="line w-4/5" />
        <span className="line w-3/5"><span className="remote-cursor" data-name="Maya" style={{ "--cursor": MAYA.color } as React.CSSProperties} /></span>
        {ROLES.map(({ id, icon: Icon }) => id !== "editor" && role === id && (
          <span key={id} className="pop absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--paper)]"><Icon size={22} aria-hidden /></span>
        ))}
      </div>
      <p aria-live="polite" className="mt-4 text-sm text-[var(--muted)]">{ROLES.find(({ id }) => id === role)!.result}</p>
    </Panel>
  );
}

const FILES = [
  { name: "vendor review.docx", lines: ["w-2/5 h-3", "w-11/12", "w-10/12", "w-full h-14", "w-3/5"] },
  { name: "meeting notes.md", lines: ["w-1/2 h-3", "w-3/5 ml-4", "w-2/3 ml-4", "w-1/2 ml-4", "w-11/12"] },
  { name: "ideas.txt", lines: ["w-full", "w-11/12", "w-10/12", "w-4/5", "w-2/5"] },
];

/** Pick a file and watch it become a page. */
export function ImportDemo() {
  const [file, setFile] = useState<number | null>(null);
  return (
    <Panel title="Bring what you've already written.">
      <div className="flex flex-wrap gap-2">
        {FILES.map(({ name }, index) => (
          <button key={name} onClick={() => setFile(index)} aria-pressed={file === index} className="btn aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent-soft)]">
            <FileText size={15} aria-hidden /> {name}
          </button>
        ))}
      </div>
      <div className="access-page mt-6" key={file}>
        {file === null
          ? <p className="absolute inset-0 flex items-center justify-center text-sm text-[var(--muted)]">Pick a file</p>
          : FILES[file].lines.map((size, index) => <span key={index} className={`line line-draw ${size}`} style={{ animationDelay: `${index * 90}ms` }} />)}
      </div>
      <p aria-live="polite" className="mt-4 text-sm text-[var(--muted)]">{file === null ? "Word, Markdown or plain text." : `${FILES[file].name} is now a document you can edit.`}</p>
    </Panel>
  );
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="reveal rounded-2xl border border-[var(--line)] bg-[var(--paper)] p-6 sm:p-8">
    <h3 className="mb-6 font-serif text-3xl font-semibold tracking-tight">{title}</h3>
    {children}
  </div>
);
