"use client";

import { ChevronDown, LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage, setPageUser } from "@/lib/api";
import type { Account } from "@/lib/types";
import { Avatar } from "@/components/ui/avatar";
import { toast } from "@/components/ui/toast";

export function Logo({ href = "/documents" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-semibold tracking-tight text-[var(--ink)]">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="2" width="15" height="20" rx="2.5" fill="var(--accent)" />
        <path d="M7 8h7M7 12h7M7 16h4" stroke="var(--paper)" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="19" cy="18" r="3" fill="var(--ink)" />
      </svg>
      Secure Docs
    </Link>
  );
}

export function AccountMenu({ user, beforeSignOut }: { user: Account; beforeSignOut?: () => Promise<boolean> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setPageUser(user.id), [user.id]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function signOut() {
    try {
      if (beforeSignOut && !(await beforeSignOut()) && !confirm("Your latest changes aren't saved. Sign out anyway?")) return;
      await api("/api/session", { method: "DELETE" });
      router.push("/login");
      router.refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  // Demo visitors never signed in, so there's no account to manage. Their demo is still there if they come back.
  if (user.demo) return <Link href="/" className="btn">Exit<span className="max-sm:sr-only">demo</span></Link>;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-[var(--hover)]"
      >
        <Avatar user={user} />
        <span className="hidden text-sm sm:inline">{user.name}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-[var(--line)] bg-[var(--sheet)] p-1.5 shadow-xl">
          <p className="px-2.5 pb-1.5 pt-1.5 text-sm font-medium">
            {user.name}
            <span className="block truncate text-xs font-normal text-[var(--muted)]">@{user.username}</span>
          </p>
          <div className="my-1 border-t border-[var(--line)]" />
          <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-[var(--hover)]">
            <LogOut size={16} aria-hidden /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function DemoNotice() {
  return (
    <p className="bg-[var(--accent)] px-4 py-1.5 text-center text-sm text-[var(--paper)]">
      This demo is yours alone and is deleted after a day.{" "}
      <Link href="/signup" className="font-medium underline underline-offset-2">Create an account</Link> to keep your work.
    </p>
  );
}

export function AppHeader({ user }: { user: Account }) {
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--paper)] print:hidden">
      {user.demo && <DemoNotice />}
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Logo />
        <div className="flex-1" />
        {!user.demo && user.accountRole === "admin" && (
          <Link href="/admin" className="btn py-1.5 text-sm">
            Admin
          </Link>
        )}
        <AccountMenu user={user} />
      </div>
    </header>
  );
}
