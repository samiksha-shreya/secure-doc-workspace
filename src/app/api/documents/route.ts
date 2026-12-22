import { createDocument, listDocuments } from "@/server/documents/documents";
import { route } from "@/server/http/route";

export const GET = route(({ db, user }) => listDocuments(db, user.id), "documents:list");
export const POST = route(({ db, user }) => createDocument(db, user.id), "documents:create");
