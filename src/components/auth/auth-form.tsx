"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { useDemo } from "@/components/landing/use-demo";
import { Logo } from "@/components/layout/app-header";

const COPY = {
  signin: {
    heading: "Welcome back.", endpoint: "/api/session", submit: "Sign in", busy: "Signing in…",
    switchText: "New to Secure Docs?", switchLabel: "Create an account", switchHref: "/signup",
  },
  signup: {
    heading: "Make your first page.", endpoint: "/api/accounts", submit: "Create account", busy: "Creating account…",
    switchText: "Already have an account?", switchLabel: "Sign in", switchHref: "/login",
  },
};

export function AuthForm({ mode, next }: { mode: "signin" | "signup"; next: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const demo = useDemo();
  const copy = COPY[mode];

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(copy.endpoint, { method: "POST", json: Object.fromEntries(new FormData(event.currentTarget)) });
      router.push(next);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(26rem,1fr)_1.25fr]">
      <div className="flex flex-col px-6 py-6 sm:px-12">
        <Logo href="/" />
        <div className="m-auto w-full max-w-sm py-10">
          <h1 className="font-serif text-5xl font-semibold leading-none tracking-tight">{copy.heading}</h1>
          <form method="post" onSubmit={submit} className="mt-9 space-y-5">
            {mode === "signup" && (
              <Field label="Name" name="name" autoComplete="name" maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
            )}
            <Field
              label="Username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={mode === "signup" ? 30 : 100}
              autoFocus={mode === "signin"}
              onChange={mode === "signin" ? (e) => setName(e.target.value) : undefined}
              hint={mode === "signup" ? "How people find you to share a document." : undefined}
            />
            <PasswordField mode={mode} />
            {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
            <button className="btn btn-primary btn-large w-full justify-center" disabled={busy}>{busy ? copy.busy : copy.submit}</button>
          </form>
          <p className="mt-7 text-sm text-[var(--muted)]">
            {copy.switchText}{" "}
            <Link href={`${copy.switchHref}?next=${encodeURIComponent(next)}`} className="font-medium text-[var(--accent)] underline underline-offset-2">
              {copy.switchLabel}
            </Link>
          </p>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Just looking?{" "}
            <button onClick={() => demo.start()} disabled={demo.starting} className="font-medium text-[var(--accent)] underline underline-offset-2">
              {demo.starting ? "Opening the demo…" : "Open the demo"}
            </button>
          </p>
        </div>
      </div>
      <Desk name={name} title={mode === "signup" && name.trim() ? `${name.trim().split(/\s/)[0]}'s first page` : undefined} />
    </main>
  );
}

/** A page on a desk, with the visitor's own cursor waiting on it. */
function Desk({ name, title }: { name: string; title?: string }) {
  const label = name.trim().split(/[\s@]/)[0] || "You";
  return (
    <div className="desk max-lg:hidden" aria-hidden>
      <div className="desk-page desk-page-back"><Lines widths={[45, 92, 80, 88, 60]} /></div>
      <div className="desk-page desk-page-middle"><Lines widths={[55, 88, 94, 70]} /></div>
      <div className="desk-page desk-page-front">
        <p className={`overflow-hidden text-ellipsis pt-7 -mt-7 font-serif text-4xl font-semibold tracking-tight transition-colors ${title ? "" : "text-[var(--placeholder)]"}`}>
          <span className="remote-cursor" data-name={label} style={{ "--cursor": "#1f5f8b" } as React.CSSProperties} />
          {title ?? "Untitled"}
        </p>
      </div>
    </div>
  );
}

const Lines = ({ widths }: { widths: number[] }) => widths.map((width, index) => <span key={index} className="desk-line" style={{ width: `${width}%` }} />);

function PasswordField({ mode }: { mode: "signin" | "signup" }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Field
        label="Password"
        name="password"
        type={shown ? "text" : "password"}
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
        minLength={mode === "signup" ? 8 : undefined}
        hint={mode === "signup" ? "At least 8 characters." : undefined}
      />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        aria-label={shown ? "Hide what you typed" : "Show what you typed"}
        data-tip={shown ? "Hide" : "Show"}
        className="tip !absolute right-2 top-[2.05rem] rounded-md p-1.5 text-[var(--muted)] hover:text-[var(--ink)]"
      >
        {shown ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

function Field({ label, hint, name, ...input }: { label: string; hint?: string; name: string } & React.ComponentProps<"input">) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-sm font-medium">{label}</label>
      <input id={name} name={name} required className="input input-large" aria-describedby={hint ? `${name}-hint` : undefined} {...input} />
      {hint && <p id={`${name}-hint`} className="mt-1 text-xs text-[var(--muted)]">{hint}</p>}
    </div>
  );
}
