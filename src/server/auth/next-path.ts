/** Where to go after signing in. Only document links are allowed, never another site. */
export function nextPath(value: string | string[] | undefined): string {
  return typeof value === "string" && /^\/documents\/[0-9a-f-]{36}$/i.test(value) ? value : "/documents";
}
