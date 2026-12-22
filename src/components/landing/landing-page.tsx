import {
  AlignCenter, Download, Image as ImageIcon, Link2, ListChecks, MessageSquare, Moon, Palette, Paperclip, Smartphone, Table,
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/layout/app-header";
import type { Account, DocumentSummary } from "@/lib/types";
import { DemoDashboard } from "./demo-dashboard";
import { Headline } from "./headline";
import { LiveDocument } from "./live-document";
import { AccessDemo, HistoryDemo, ImportDemo } from "./tour";

const EXTRAS = [
  { icon: Table, label: "Tables", tip: "Add rows, merge cells, drag columns wider" },
  { icon: ImageIcon, label: "Images", tip: "Paste, drop or insert, then resize" },
  { icon: Paperclip, label: "Attachments", tip: "Any file, up to 4 MB" },
  { icon: ListChecks, label: "Checklists", tip: "Tick things off as you go" },
  { icon: MessageSquare, label: "Comments", tip: "Reply, resolve, reopen" },
  { icon: Palette, label: "Colour", tip: "Text colour, highlight, fonts and sizes" },
  { icon: AlignCenter, label: "Alignment", tip: "Left, centre, right or justified" },
  { icon: Link2, label: "Links", tip: "Select text, paste an address" },
  { icon: Download, label: "Export", tip: "Markdown, or PDF from the print dialog" },
  { icon: Moon, label: "Dark mode", tip: "Follows your system setting" },
  { icon: Smartphone, label: "Phone", tip: "The whole editor, on a small screen" },
];

export function LandingPage({ user, demoDocuments }: { user: Account | null; demoDocuments: DocumentSummary[] }) {
  const member = user !== null && !user.demo;
  const writeHref = member ? "/documents" : "/signup";
  return (
    <div className="ruled overflow-x-clip">
      <header className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4">
        <Logo href="/" />
        <div className="ml-auto flex items-center gap-2">
          {user ? <Link href="/documents" className={member ? "btn" : "btn btn-ghost"}>{member ? "Your documents" : "Back to demo"}</Link> : <Link href="/login" className="btn btn-ghost">Sign in</Link>}
          {!member && <Link href="/signup" className={user ? "btn max-sm:hidden" : "btn"}>Create account</Link>}
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-x-12 gap-y-14 px-4 pt-10 lg:min-h-[calc(100svh-7rem)] lg:grid-cols-[1fr_1.1fr] lg:pt-0">
          <div>
            <Headline />
            <p className="mt-7 max-w-sm text-lg text-[var(--muted)]">A shared page for drafts, plans and lists. The one here is live: click in and type.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={writeHref} className="btn btn-primary btn-large">{member ? "Open your documents" : "Start writing"}</Link>
              <a href="#demo" className="btn btn-large">Look around first</a>
            </div>
          </div>
          <LiveDocument />
        </section>

        <DemoDashboard user={user} documents={demoDocuments} />

        <section aria-label="What it does" className="mx-auto max-w-6xl space-y-5 px-4 pt-28">
          <HistoryDemo />
          <div className="grid gap-5 lg:grid-cols-2"><AccessDemo /><ImportDemo /></div>
          <ul className="mx-auto flex max-w-4xl flex-wrap justify-center gap-2 pt-10">
            {EXTRAS.map(({ icon: Icon, label, tip }) => (
              <li key={label} tabIndex={0} data-tip={tip} data-tip-side="top" className="tip extra flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--sheet)] px-4 py-2 text-sm font-medium">
                <Icon size={16} className="text-[var(--accent)]" aria-hidden /> {label}
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 pt-28">
          <Link href={writeHref} className="blank-page reveal group block rounded-2xl border border-[var(--line)] bg-[var(--sheet)] px-8 py-16 sm:px-16 sm:py-24">
            <span className="font-serif text-4xl font-semibold tracking-tight text-[var(--placeholder)] transition-colors group-hover:text-[var(--ink)] sm:text-6xl"><span className="blank-caret" aria-hidden />Start a blank page</span>
          </Link>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl items-center justify-between px-4 pb-10 text-sm text-[var(--muted)]">
        <span>Secure Docs</span>
        <a href="https://github.com/samiksha-shreya/secure-doc-workspace" className="underline underline-offset-2 hover:text-[var(--ink)]">Source on GitHub</a>
      </footer>
    </div>
  );
}
