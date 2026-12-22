import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { FileDocumentView } from "@/components/documents/file-document-view";
import { getDatabase } from "@/server/db/client";
import { getDocument } from "@/server/documents/documents";
import { listFileVersions } from "@/server/documents/file-documents";
import { ApiError } from "@/server/http/errors";
import { currentUser } from "@/server/auth/session";
import type { DocumentDetail, FileVersionSummary } from "@/lib/types";
import { DocumentEditor } from "@/components/editor/document-editor";

export default async function DocumentPage({ params }: PageProps<"/documents/[id]">) {
  const user = await currentUser();
  const { id } = await params;
  if (!user) redirect(`/login?next=${encodeURIComponent(`/documents/${id}`)}`);

  const db = await getDatabase();
  let document: DocumentDetail | null = null;
  let versions: FileVersionSummary[] = [];
  try {
    if (/^[0-9a-f-]{36}$/i.test(id)) {
      document = await getDocument(db, user.id, id);
      if (document.kind === "file") {
        versions = await listFileVersions(db, user.id, id);
      }
    }
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }

  if (!document) {
    return (
      <>
        <AppHeader user={user} />
        <main className="mx-auto max-w-md px-4 py-24 text-center">
          <h1 className="text-xl font-semibold">You can&apos;t open this document</h1>
          <p className="mt-2 text-[var(--muted)]">
            It may have been deleted, or {user.name} doesn&apos;t have access. Ask the owner to share it with @{user.username}.
          </p>
          <Link href="/documents" className="btn btn-primary mt-6">Back to documents</Link>
        </main>
      </>
    );
  }

  if (document.kind === "file") {
    return <FileDocumentView key={`${user.id}:${id}`} initial={document} initialVersions={versions} user={user} />;
  }

  return <DocumentEditor key={`${user.id}:${id}`} initial={document} user={user} />;
}
