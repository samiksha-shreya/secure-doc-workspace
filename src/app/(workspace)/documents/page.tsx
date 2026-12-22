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
  const documents = await listDocuments(await getDatabase(), user.id);
  return (
    <>
      <AppHeader user={user} />
      <DocumentList key={user.id} documents={documents} user={user} />
    </>
  );
}
