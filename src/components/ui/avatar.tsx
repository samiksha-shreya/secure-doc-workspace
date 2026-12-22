import type { User } from "@/lib/types";

const initials = (name: string) =>
  name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");

export function Avatar({ user, size = 28, ring = false }: { user: User; size?: number; ring?: boolean }) {
  return (
    <span
      title={user.name}
      aria-label={user.name}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ${
        ring ? "ring-2 ring-[var(--paper)]" : ""
      }`}
      style={{ width: size, height: size, background: user.color, fontSize: size * 0.38 }}
    >
      {initials(user.name)}
    </span>
  );
}
