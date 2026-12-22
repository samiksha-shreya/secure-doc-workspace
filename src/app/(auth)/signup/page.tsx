import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { nextPath } from "@/server/auth/next-path";
import { currentUser } from "@/server/auth/session";

export const metadata = { title: "Create account · Secure Docs" };

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const next = nextPath((await searchParams).next);
  const user = await currentUser();
  if (user && !user.demo) redirect(next);
  return <AuthForm mode="signup" next={next} />;
}
