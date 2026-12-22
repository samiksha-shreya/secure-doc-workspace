import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminConsole } from "@/components/admin/admin-console";
import { AppHeader } from "@/components/layout/app-header";
import { listAccounts } from "@/server/auth/accounts";
import { listGroups } from "@/server/auth/groups";
import { currentUser } from "@/server/auth/session";
import { getDatabase } from "@/server/db/client";

export const metadata = { title: "Admin · Secure Docs" };

export default async function AdminPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/admin");

  if (user.accountRole !== "admin") {
    return (
      <>
        <AppHeader user={user} />
        <main className="mx-auto max-w-md px-4 py-24 text-center">
          <h1 className="text-xl font-semibold">Admin access required</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Only administrators can manage account roles and groups.
          </p>
          <Link href="/documents" className="btn btn-primary mt-6">Back to documents</Link>
        </main>
      </>
    );
  }

  const db = await getDatabase();
  const [users, groups] = await Promise.all([
    listAccounts(db, user.id),
    listGroups(db, user.id),
  ]);

  return (
    <>
      <AppHeader user={user} />
      <AdminConsole initialUsers={users} initialGroups={groups} currentUserId={user.id} />
    </>
  );
}
