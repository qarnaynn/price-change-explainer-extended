export type ApiFailure = { status: number; message: string; fields: Record<string, string>; data: Record<string, unknown> };

export function toFailure(e: unknown): ApiFailure {
  const err = e as { statusCode?: number; status?: number; data?: { message?: string; data?: Record<string, unknown> }; message?: string };
  const status = err.statusCode ?? err.status ?? 0;
  const payload = err.data?.data ?? {};
  const fields = (payload.fields as Record<string, string> | undefined) ?? {};
  if (payload.field && typeof payload.field === "string" && err.data?.message) fields[payload.field] = err.data.message;
  let message = err.data?.message ?? "";
  if (!message) message = status === 0 ? "Could not reach the server. Check your connection and try again." : "Something went wrong. Try again.";
  if (status >= 500) message = "The server had a problem. Try again in a moment.";
  return { status, message, fields, data: payload };
}

export async function api<T>(url: string, opts: { method?: "GET" | "POST" | "PATCH"; body?: unknown; query?: Record<string, string | number | undefined> } = {}): Promise<T> {
  return await $fetch<T>(url, {
    method: opts.method ?? "GET",
    body: opts.body as Record<string, unknown> | undefined,
    query: opts.query,
    headers: { "X-Requested-With": "XMLHttpRequest" },
    credentials: "same-origin",
  });
}
