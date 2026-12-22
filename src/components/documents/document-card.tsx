import { Users } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { ROLE_LABEL, timeAgo } from "@/lib/format";
import type { DocumentSummary } from "@/lib/types";

/** A small page showing the top of the document. `action` covers the card; `menu` sits on top of it. */
export function DocumentCard({
  document, index, action, menu,
}: { document: DocumentSummary; index: number; action: ReactNode; menu?: ReactNode }) {
  const owned = document.role === "owner";
  const edited = `Last edited by ${document.updatedByName}, ${timeAgo(document.updatedAt)}`;
  return (
    <li className="doc-card group relative" style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}>
      <div className="doc-card-stage">
        <div className="doc-card-page" aria-hidden inert>
          <div className="doc-prose" dangerouslySetInnerHTML={{ __html: document.preview }} />
        </div>
      </div>
      <div className="px-1 pt-3">
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate font-medium">{document.title}</h2>
          {menu}
        </div>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--muted)]">
          {!owned && <Avatar user={document.owner} size={15} />}
          <span className="truncate">{owned ? "Owned by you" : `Shared by ${document.owner.name.split(" ")[0]} · ${ROLE_LABEL[document.role]}`}</span>
          {owned && document.sharedWithCount > 0 && (
            <span className="tip z-10 inline-flex items-center gap-0.5" data-tip={`Shared with ${document.sharedWithCount}`}><Users size={11} aria-hidden /> {document.sharedWithCount}</span>
          )}
          <span className="tip z-10 ml-auto whitespace-nowrap max-sm:hidden" data-tip={edited} data-tip-side="left" suppressHydrationWarning>{timeAgo(document.updatedAt)}</span>
        </p>
      </div>
      {action}
    </li>
  );
}

/** Filter tabs with counts and a marker that slides to the chosen one. */
export function FilterTabs<T extends string>({
  tabs, value, onChange,
}: { tabs: [T, string, number][]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="tablist" aria-label="Filter documents" className="flex gap-1 rounded-full bg-[var(--hover)] p-1">
      {tabs.map(([id, label, count]) => (
        <button
          key={id}
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className="rounded-full px-3 py-1 text-sm text-[var(--muted)] transition-colors hover:text-[var(--ink)] aria-selected:bg-[var(--sheet)] aria-selected:font-medium aria-selected:text-[var(--ink)] aria-selected:shadow-sm"
        >
          {label} <span className="ml-0.5 text-xs opacity-70">{count}</span>
        </button>
      ))}
    </div>
  );
}
