import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { nextPath } from "@/server/auth/next-path";
import { currentUser } from "@/server/auth/session";

export const metadata = { title: "Sign in · Secure Docs" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = nextPath((await searchParams).next);
  const user = await currentUser();
  if (user && !user.demo) redirect(next);
  return <AuthForm mode="signin" next={next} />;
}
