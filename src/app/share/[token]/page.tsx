import { PublicShareViewer, type PublicShareDocument } from "@/components/share/public-share-viewer";
import { getDatabase } from "@/server/db/client";
import { resolvePublicShareLink } from "@/server/documents/share-links";

export const dynamic = "force-dynamic";

export default async function ShareLinkPage({ params }: PageProps<"/share/[token]">) {
  const { token } = await params;
  let initial: PublicShareDocument | null = null;
  try {
    initial = await resolvePublicShareLink(await getDatabase(), token);
  } catch {
    initial = null;
  }
  return <PublicShareViewer token={token} initial={initial} />;
}
