"use client";

import { ArrowRight, Search } from "lucide-react";
import { useState } from "react";
import { DocumentCard, FilterTabs } from "@/components/documents/document-card";
import type { Account, DocumentSummary } from "@/lib/types";
import { useDemo } from "./use-demo";

type Filter = "all" | "owned" | "shared";

/** The real documents page with the demo's documents. Opening one starts the demo there. */
export function DemoDashboard({ user, documents }: { user: Account | null; documents: DocumentSummary[] }) {
  const { start, starting } = useDemo(user);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const inFilter = (document: DocumentSummary, value: Filter) => value === "all" || (document.role === "owner") === (value === "owned");
  const count = (value: Filter) => documents.filter((document) => inFilter(document, value)).length;
  const visible = documents.filter((document) =>
    inFilter(document, filter) && `${document.title} ${document.excerpt}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <section id="demo" aria-labelledby="demo-title" className="mx-auto max-w-6xl scroll-mt-6 px-4 pt-28">
      <div className="reveal flex flex-wrap items-end justify-between gap-5">
        <h2 id="demo-title" className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">No account? Use this one.</h2>
        <button className="btn btn-primary btn-large" onClick={() => start()} disabled={starting}>
          {starting ? "Opening…" : "Open the demo"} <ArrowRight size={17} aria-hidden />
        </button>
      </div>
      <div className="reveal mt-8 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--paper)] shadow-[0_30px_80px_var(--shadow)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
          <FilterTabs<Filter>
            tabs={[["all", "All", count("all")], ["owned", "Owned by me", count("owned")], ["shared", "Shared with me", count("shared")]]}
            value={filter}
            onChange={setFilter}
          />
          <label className="relative w-full sm:w-52">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" aria-hidden />
            <span className="sr-only">Search the demo documents</span>
            <input className="input rounded-full pl-9" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>
        <ul key={filter} className="grid min-h-[17rem] grid-cols-2 gap-x-5 gap-y-7 p-5 md:grid-cols-3 lg:grid-cols-5">
          {visible.map((document, index) => (
            <DocumentCard
              key={document.id}
              document={document}
              index={index}
              action={
                <button
                  className="absolute inset-0 rounded-xl disabled:cursor-progress"
                  aria-label={`Open ${document.title} in the demo`}
                  disabled={starting}
                  onClick={() => start(documents.indexOf(document))}
                />
              }
            />
          ))}
          {visible.length === 0 && <li className="col-span-full self-center text-center text-sm text-[var(--muted)]">Nothing matches that.</li>}
        </ul>
      </div>
    </section>
  );
}
