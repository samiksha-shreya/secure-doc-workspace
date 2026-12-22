"use client";

import { Check, Link2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/format";
import type { Account, Collaborator, GroupShareSummary, GroupSummary, Role, ShareLinkSummary, ShareRole, User } from "@/lib/types";

export function ShareDialog({
  documentId, title, role, user, onClose,
}: { documentId: string; title: string; role: Role; user: User | Account; onClose: () => void }) {
  const router = useRouter();
  const [collaborators, setCollaborators] = useState<Collaborator[] | null>(null);
  const [groupShares, setGroupShares] = useState<GroupShareSummary[]>([]);
  const [allGroups, setAllGroups] = useState<GroupSummary[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [groupRole, setGroupRole] = useState<ShareRole>("viewer");
  const [links, setLinks] = useState<ShareLinkSummary[]>([]);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const isAdmin = "accountRole" in user && user.accountRole === "admin";
  const [newRole, setNewRole] = useState<ShareRole>(isAdmin ? "editor" : "viewer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const canManage = role === "owner" || isAdmin;
  const url = `/api/documents/${documentId}/shares`;

  useEffect(() => {
    api<Collaborator[]>(url).then(setCollaborators, (e) => setError(errorMessage(e)));
    if (canManage) {
      api<ShareLinkSummary[]>(`/api/documents/${documentId}/links`).then(setLinks).catch(() => {});
      api<GroupShareSummary[]>(`/api/documents/${documentId}/group-shares`).then(setGroupShares).catch(() => {});
      api<GroupSummary[]>("/api/groups").then((gs) => {
        setAllGroups(gs);
        if (gs[0]) setSelectedGroupId(gs[0].id);
      }).catch(() => {});
    }
  }, [url, documentId, canManage]);

  async function grant(target: string, targetRole: ShareRole) {
    setBusy(true);
    setError(null);
    try {
      setCollaborators(await api<Collaborator[]>(url, { method: "POST", json: { username: target, role: targetRole } }));
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    const value = username.trim();
    if (!value) return setError("Enter a username.");
    if (await grant(value, newRole)) {
      toast(`Shared with ${value}.`);
      setUsername("");
    }
  }

  async function remove(target: User) {
    const leaving = target.id === user.id;
    if (leaving && !confirm(`Leave "${title}"? You'll lose access until the owner shares it again.`)) return;
    try {
      await api(url, { method: "DELETE", json: { userId: target.id } });
      if (leaving) {
        router.push("/documents");
        return;
      }
      setCollaborators((current) => current?.filter((c) => c.user.id !== target.id) ?? null);
      toast(`${target.name} no longer has access.`);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function shareWithGroup(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedGroupId) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api<GroupShareSummary[]>(`/api/documents/${documentId}/group-shares`, {
        method: "POST",
        json: { groupId: selectedGroupId, role: groupRole },
      });
      setGroupShares(next);
      toast("Shared with group.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function unshareGroup(groupId: string) {
    try {
      const next = await api<GroupShareSummary[]>(`/api/documents/${documentId}/group-shares`, {
        method: "DELETE",
        json: { groupId },
      });
      setGroupShares(next);
      toast("Removed group access.");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function createTemporaryLink() {
    setBusy(true);
    setError(null);
    try {
      const created = await api<{ id: string; url: string; expiresAt: string; createdAt: string }>(
        `/api/documents/${documentId}/links`,
        { method: "POST", json: { durationMinutes } },
      );
      const fullUrl = `${window.location.origin}${created.url}`;
      setCreatedUrl(fullUrl);
      await navigator.clipboard?.writeText(fullUrl).catch(() => {});
      setLinks((cur) => [{ id: created.id, expiresAt: created.expiresAt, createdAt: created.createdAt, createdByName: user.name }, ...cur]);
      toast("Temporary view-only link created and copied.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function revokeLink(linkId: string) {
    try {
      await api(`/api/documents/${documentId}/links/${linkId}`, { method: "DELETE" });
      setLinks((cur) => cur.filter((l) => l.id !== linkId));
      toast("Link revoked.");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Modal title={`Share "${title}"`} onClose={onClose}>
      {canManage ? (
        <form onSubmit={invite} noValidate className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="share-username">Username</label>
          <input
            id="share-username"
            className="input min-w-0 flex-1"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Add people by username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
          />
          <label className="sr-only" htmlFor="share-role">Access</label>
          <select id="share-role" className="input w-auto" value={newRole} onChange={(e) => setNewRole(e.target.value as ShareRole)}>
            {isAdmin && <option value="editor">Can edit</option>}
            <option value="viewer">Can view</option>
          </select>
          <button className="btn btn-primary" disabled={busy}>Share</button>
        </form>
      ) : (
        <p className="rounded-lg bg-[var(--hover)] px-3 py-2 text-sm">Only the owner or an admin can change who has access.</p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{error}</p>}

      <h3 className="mb-2 mt-5 text-sm font-medium">People with access</h3>
      {!collaborators ? (
        <p className="text-sm text-[var(--muted)]">Loading…</p>
      ) : (
        <ul className="space-y-1">
          {collaborators.map(({ user: person, role: personRole }) => (
            <li key={person.id} className="flex items-center gap-3 rounded-lg px-1 py-1.5">
              <Avatar user={person} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{person.name}{person.id === user.id && " (you)"}</span>
                <span className="block truncate text-xs text-[var(--muted)]">@{person.username}</span>
              </span>
              {canManage && personRole !== "owner" ? (
                <>
                  <label className="sr-only" htmlFor={`role-${person.id}`}>Access for {person.name}</label>
                  <select
                    id={`role-${person.id}`}
                    className="rounded-md bg-transparent px-1 py-1 text-sm hover:bg-[var(--hover)]"
                    value={personRole}
                    onChange={(e) => grant(person.username, e.target.value as ShareRole)}
                  >
                    {isAdmin && <option value="editor">Can edit</option>}
                    <option value="viewer">Can view</option>
                  </select>
                  <button onClick={() => remove(person)} className="rounded p-1 text-[var(--muted)] hover:text-[var(--danger)]" aria-label={`Remove ${person.name}`}>
                    <Trash2 size={15} />
                  </button>
                </>
              ) : (
                <span className="text-sm text-[var(--muted)]">{ROLE_LABEL[personRole]}</span>
              )}
              {!canManage && person.id === user.id && (
                <button onClick={() => remove(person)} className="btn btn-ghost text-xs">Leave</button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canManage && (allGroups.length > 0 || groupShares.length > 0) && (
        <div className="mt-5 border-t border-[var(--line)] pt-4">
          <h3 className="mb-2 text-sm font-medium">Groups with access</h3>
          {allGroups.length > 0 && (
            <form onSubmit={shareWithGroup} className="mb-2 flex flex-wrap gap-2">
              <select aria-label="Group" className="input min-w-0 flex-1" value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)}>
                {allGroups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name} ({g.members.length})</option>
                ))}
              </select>
              <select aria-label="Group access" className="input w-auto" value={groupRole} onChange={(e) => setGroupRole(e.target.value as ShareRole)}>
                {isAdmin && <option value="editor">Can edit</option>}
                <option value="viewer">Can view</option>
              </select>
              <button className="btn" disabled={busy}>Add group</button>
            </form>
          )}
          <ul className="space-y-1">
            {groupShares.map((g) => (
              <li key={g.groupId} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm">
                <span>{g.groupName} ({g.memberCount} members) · {ROLE_LABEL[g.role]}</span>
                <button onClick={() => unshareGroup(g.groupId)} className="rounded p-1 text-[var(--muted)] hover:text-[var(--danger)]" aria-label={`Remove group ${g.groupName}`}>
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {canManage && (
        <div className="mt-5 border-t border-[var(--line)] pt-4">
          <h3 className="mb-2 text-sm font-medium">Temporary view-only links</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Link expiry"
              className="input w-auto"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            >
              <option value={15}>15 minutes</option>
              <option value={60}>1 hour</option>
              <option value={1440}>24 hours</option>
            </select>
            <button type="button" className="btn btn-primary" onClick={createTemporaryLink} disabled={busy}>
              Create view-only link
            </button>
          </div>
          {createdUrl && (
            <div className="mt-2 rounded-lg bg-[var(--hover)] p-2 text-xs">
              <p className="font-medium">New link (shown once, copied):</p>
              <code className="mt-1 block break-all select-all">{createdUrl}</code>
            </div>
          )}
          {links.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {links.map((link) => (
                <li key={link.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-xs">
                  <span suppressHydrationWarning>
                    Created by {link.createdByName} · Expires {new Date(link.expiresAt).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => revokeLink(link.id)}
                    className="btn py-0.5 text-xs text-[var(--danger)]"
                  >
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-5 flex items-center justify-between border-t border-[var(--line)] pt-4">
        <p className="text-xs text-[var(--muted)]">Workspace link works only for signed-in collaborators.</p>
        <button className="btn" onClick={copyLink}>
          {copied ? <Check size={15} aria-hidden /> : <Link2 size={15} aria-hidden />} {copied ? "Copied" : "Copy workspace link"}
        </button>
      </div>
    </Modal>
  );
}
