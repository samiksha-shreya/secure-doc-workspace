import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { getDatabase } from "@/server/db/client";
import { listDocuments } from "@/server/documents/documents";
import { currentUser } from "@/server/auth/session";
import { DocumentList } from "@/components/documents/document-list";

export const metadata = { title: "Documents · Secure Docs" };

export default async function DocumentsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const db = await getDatabase();
  const [documents, trashedDocuments] = await Promise.all([
    listDocuments(db, user.id, { scope: "all" }),
    listDocuments(db, user.id, { scope: "trash" }),
  ]);
  return (
    <>
      <AppHeader user={user} />
      <DocumentList key={user.id} documents={documents} trashedDocuments={trashedDocuments} user={user} />
    </>
  );
}
