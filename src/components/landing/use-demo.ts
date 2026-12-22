"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import type { Account } from "@/lib/types";

/** Creates a demo workspace and opens it, or one of its documents. */
export function useDemo(user: Account | null = null) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);

  async function start(documentIndex?: number) {
    if (starting) return;
    // The demo has its own session, so it replaces the one that's open.
    if (user && !user.demo && !confirm(`Opening the demo signs you out of ${user.username}. Your documents stay saved. Continue?`)) return;
    setStarting(true);
    try {
      const { documentIds } = await api<{ documentIds: string[] }>("/api/demo", { method: "POST" });
      router.push(documentIndex === undefined ? "/documents" : `/documents/${documentIds[documentIndex]}`);
    } catch (error) {
      toast(errorMessage(error), "error");
      setStarting(false);
    }
  }
  return { start, starting };
}
