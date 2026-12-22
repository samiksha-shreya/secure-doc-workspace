import { LandingPage } from "@/components/landing/landing-page";
import { currentUser } from "@/server/auth/session";
import { demoSummaries } from "@/server/demo/content";

export default async function Home() {
  return <LandingPage user={await currentUser()} demoDocuments={demoSummaries()} />;
}
