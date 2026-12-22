"use client";

import { Plus, Shield, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { toast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import type { AccountRole, GroupSummary, User } from "@/lib/types";

export interface AdminAccountRow extends User {
  accountRole: AccountRole;
}

export function AdminConsole({
  initialUsers,
  initialGroups,
  currentUserId,
}: {
  initialUsers: AdminAccountRow[];
  initialGroups: GroupSummary[];
  currentUserId: string;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [groups, setGroups] = useState(initialGroups);
  const [groupName, setGroupName] = useState("");
  const [memberInput, setMemberInput] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function updateRole(userId: string, accountRole: AccountRole) {
    try {
      const updated = await api<AdminAccountRow>(`/api/accounts/${userId}`, {
        method: "PATCH",
        json: { accountRole },
      });
      setUsers((cur) => cur.map((u) => (u.id === userId ? updated : u)));
      toast(`Updated ${updated.name}'s role to ${accountRole}. Takes effect on their next action.`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function createNewGroup(event: React.FormEvent) {
    event.preventDefault();
    const clean = groupName.trim();
    if (!clean) return;
    setBusy(true);
    try {
      const created = await api<GroupSummary>("/api/groups", { method: "POST", json: { name: clean } });
      setGroups((cur) => [created, ...cur]);
      setGroupName("");
      toast(`Created group "${created.name}".`);
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function addMember(groupId: string) {
    const user = memberInput[groupId] ?? users[0]?.id;
    if (!user) return;
    try {
      const updated = await api<GroupSummary>(`/api/groups/${groupId}/members`, {
        method: "POST",
        json: { user },
      });
      setGroups((cur) => cur.map((g) => (g.id === groupId ? updated : g)));
      toast(`Added member to "${updated.name}".`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function removeMember(groupId: string, userId: string) {
    try {
      const updated = await api<GroupSummary>(`/api/groups/${groupId}/members`, {
        method: "DELETE",
        json: { userId },
      });
      setGroups((cur) => cur.map((g) => (g.id === groupId ? updated : g)));
      toast("Removed member immediately.");
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function removeGroup(groupId: string, name: string) {
    if (!confirm(`Delete group "${name}"?`)) return;
    try {
      await api(`/api/groups/${groupId}`, { method: "DELETE" });
      setGroups((cur) => cur.filter((g) => g.id !== groupId));
      toast(`Deleted group "${name}".`);
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Admin Console</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Manage account roles and user groups. Role and group changes take effect on the very next request.
          </p>
        </div>
        <Link href="/documents" className="btn">Back to documents</Link>
      </div>

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--sheet)] p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Shield size={18} aria-hidden /> User Roles
        </h2>
        <ul className="mt-4 divide-y divide-[var(--line)]">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex items-center gap-3">
                <Avatar user={u} size={34} />
                <div>
                  <p className="text-sm font-medium">{u.name}{u.id === currentUserId ? " (you)" : ""}</p>
                  <p className="text-xs text-[var(--muted)]">@{u.username}</p>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <span className="sr-only">Role for {u.name}</span>
                <select
                  aria-label={`Role for ${u.name}`}
                  className="input w-auto"
                  value={u.accountRole}
                  onChange={(e) => updateRole(u.id, e.target.value as AccountRole)}
                >
                  <option value="admin">Admin</option>
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--sheet)] p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Users size={18} aria-hidden /> Groups
        </h2>
        <form onSubmit={createNewGroup} className="mt-4 flex flex-wrap gap-2">
          <input
            aria-label="New group name"
            className="input min-w-0 flex-1"
            placeholder="New group name (e.g., Finance Team)"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
          />
          <button className="btn btn-primary" disabled={busy}>
            <Plus size={15} aria-hidden /> Create group
          </button>
        </form>

        {groups.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--muted)]">No groups yet. Create one to share documents with multiple users at once.</p>
        ) : (
          <ul className="mt-5 space-y-4">
            {groups.map((group) => (
              <li key={group.id} className="rounded-xl border border-[var(--line)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium">{group.name} ({group.members.length} members)</h3>
                  <button
                    onClick={() => removeGroup(group.id, group.name)}
                    className="btn py-1 text-xs text-[var(--danger)]"
                  >
                    <Trash2 size={13} aria-hidden /> Delete group
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <select
                    aria-label={`Select user to add to ${group.name}`}
                    className="input w-auto min-w-44"
                    value={memberInput[group.id] ?? users[0]?.id ?? ""}
                    onChange={(e) => setMemberInput((cur) => ({ ...cur, [group.id]: e.target.value }))}
                  >
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} (@{u.username})</option>
                    ))}
                  </select>
                  <button type="button" className="btn" onClick={() => addMember(group.id)}>
                    <UserPlus size={14} aria-hidden /> Add member
                  </button>
                </div>
                {group.members.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {group.members.map((m) => (
                      <li key={m.id} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--hover)] px-3 py-1 text-xs">
                        <span>{m.name} (@{m.username})</span>
                        <button
                          type="button"
                          onClick={() => removeMember(group.id, m.id)}
                          className="text-[var(--muted)] hover:text-[var(--danger)]"
                          aria-label={`Remove ${m.name} from ${group.name}`}
                        >
                          <UserMinus size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
