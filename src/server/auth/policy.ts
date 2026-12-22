import type { AccountRole, Role } from "@/lib/types";
import type { Database } from "@/server/db/client";
import type { DocumentRecord } from "@/server/db/models";
import { ApiError, notFound } from "@/server/http/errors";

export type Action =
  | "session:active"
  | "auth:login"
  | "auth:signup"
  | "session:end"
  | "demo:create"
  | "health:read"
  | "share-link:read"
  | "accounts:list"
  | "accounts:change-role"
  | "groups:list"
  | "groups:manage"
  | "documents:list"
  | "documents:create"
  | "documents:read"
  | "documents:edit"
  | "documents:delete"
  | "documents:restore"
  | "documents:purge"
  | "documents:share"
  | "documents:share-edit"
  | "documents:leave"
  | "documents:links"
  | "versions:read"
  | "versions:write"
  | "files:read"
  | "files:write"
  | "comments:read"
  | "comments:write";

export interface PolicyDecision {
  allowed: boolean;
  hidden: boolean;
  accountRole?: AccountRole;
  documentRole?: Role;
}

const PUBLIC_ACTIONS = new Set<Action>(["auth:login", "auth:signup", "session:end", "demo:create", "health:read", "share-link:read"]);
const ROLE_RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };

export function highestRole(roles: Role[]): Role | null {
  if (!roles.length) return null;
  return [...roles].sort((a, b) => ROLE_RANK[b] - ROLE_RANK[a])[0];
}

/** Resolves effective document role from ownership + direct shares + group shares, then caps by account role. */
export function resolveEffectiveDocumentRole(
  accountRole: AccountRole,
  userId: string,
  document: Pick<DocumentRecord, "ownerId" | "shares" | "groupShares">,
  userGroupIds: Set<string>,
): Role | null {
  if (accountRole === "admin") return "owner";

  const grants: Role[] = [];
  if (document.ownerId === userId) grants.push("owner");
  const direct = document.shares?.find((share) => share.userId === userId);
  if (direct) grants.push(direct.role);
  for (const groupShare of document.groupShares ?? []) {
    if (userGroupIds.has(groupShare.groupId)) grants.push(groupShare.role);
  }

  const granted = highestRole(grants);
  if (!granted) return null;
  if (accountRole === "viewer") return "viewer";
  return granted;
}

/**
 * Single shared authorization policy. Reads accountRole and group memberships from Mongo on every check
 * so role and group changes take effect on the very next request.
 */
export async function can(
  db: Database,
  userId: string | null,
  action: Action,
  docOrId?: string | PolicyDocument | null,
): Promise<PolicyDecision> {
  if (!userId) {
    return { allowed: PUBLIC_ACTIONS.has(action), hidden: false };
  }

  const user = await db.domain.User.findById(userId).lean();
  if (!user || (user.demoUntil && user.demoUntil <= new Date())) {
    return { allowed: false, hidden: false };
  }

  const accountRole = user.accountRole;
  if (PUBLIC_ACTIONS.has(action) || action === "session:active") {
    return { allowed: true, hidden: false, accountRole };
  }
  if (action === "accounts:list" || action === "accounts:change-role" || action === "groups:manage") {
    return { allowed: accountRole === "admin", hidden: false, accountRole };
  }
  if (action === "groups:list") {
    return { allowed: accountRole === "admin" || accountRole === "editor", hidden: false, accountRole };
  }
  if (action === "documents:list") {
    return { allowed: true, hidden: false, accountRole };
  }
  if (action === "documents:create") {
    return { allowed: accountRole !== "viewer", hidden: false, accountRole };
  }

  if (!docOrId) {
    return { allowed: false, hidden: false, accountRole };
  }

  const document = typeof docOrId === "string"
    ? await db.domain.Document.findById(docOrId).lean()
    : docOrId;

  if (!document) {
    return { allowed: false, hidden: true, accountRole };
  }

  if (accountRole === "admin") {
    return { allowed: true, hidden: false, accountRole, documentRole: "owner" };
  }

  const groups = await db.domain.Group.find({ memberIds: userId }, { _id: 1 }).lean();
  const groupIds = new Set(groups.map((g) => g._id));
  const effectiveRole = resolveEffectiveDocumentRole(accountRole, userId, document, groupIds);

  if (!effectiveRole) {
    return { allowed: false, hidden: true, accountRole };
  }

  if (accountRole === "viewer") {
    const readOnlyAllowed = action === "documents:read" || action === "files:read" || action === "comments:read" || action === "documents:leave";
    return { allowed: readOnlyAllowed, hidden: false, accountRole, documentRole: "viewer" };
  }

  // Account role is "editor"
  const isOwner = effectiveRole === "owner";
  const canEdit = effectiveRole === "owner" || effectiveRole === "editor";
  let allowed = false;
  switch (action) {
    case "documents:read":
    case "files:read":
    case "comments:read":
    case "documents:leave":
      allowed = true;
      break;
    case "documents:edit":
    case "files:write":
    case "comments:write":
    case "versions:read":
    case "versions:write":
      allowed = canEdit;
      break;
    case "documents:delete":
    case "documents:restore":
    case "documents:purge":
    case "documents:share":
    case "documents:links":
      allowed = isOwner;
      break;
    case "documents:share-edit":
      allowed = false; // Editors can share view-only access; only Admins can grant editor access.
      break;
    default:
      allowed = false;
  }

  return { allowed, hidden: false, accountRole, documentRole: effectiveRole };
}

export async function assertCan(
  db: Database,
  userId: string,
  action: Action,
  docOrId?: string | PolicyDocument | null,
  forbiddenMessage?: string,
): Promise<PolicyDecision> {
  const decision = await can(db, userId, action, docOrId);
  if (decision.allowed) return decision;
  if (decision.hidden) throw notFound();
  if (!decision.accountRole) throw new ApiError(401, "Sign in to continue.");
  throw new ApiError(403, forbiddenMessage ?? "You don't have permission to do that.");
}

export async function visibleDocumentFilter(db: Database, userId: string) {
  const decision = await can(db, userId, "documents:list");
  if (!decision.allowed) return { _id: { $in: [] } };
  if (decision.accountRole === "admin") return {};
  const groups = await db.domain.Group.find({ memberIds: userId }, { _id: 1 }).lean();
  const groupIds = groups.map((group) => group._id);
  return {
    $or: [
      { ownerId: userId },
      { "shares.userId": userId },
      ...(groupIds.length ? [{ "groupShares.groupId": { $in: groupIds } }] : []),
    ],
  };
}

export type PolicyDocument = DocumentRecord;
