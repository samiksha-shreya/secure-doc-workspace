/** Browser-side fetch wrapper. Errors carry the server's human-readable message. */
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

let pageUser: string | null = null;

/** Names the account this page was loaded for, so a sign-in in another tab can't change who a save belongs to. */
export function setPageUser(userId: string) {
  pageUser = userId;
}

export async function api<T = unknown>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: {
        ...(json === undefined ? {} : { "Content-Type": "application/json" }),
        ...(pageUser ? { "X-Workspace-User": pageUser } : {}),
      },
      body: json === undefined ? rest.body : JSON.stringify(json),
    });
  } catch {
    throw new RequestError(0, "Can't reach the server. Check your connection.");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new RequestError(response.status, body.error ?? `Request failed (${response.status}).`, body);
  }
  return body as T;
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";
