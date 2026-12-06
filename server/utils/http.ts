import type { H3Event } from "h3";
import { getQuery, getRequestHeader, getRequestIP, readBody } from "h3";
import type { ZodType } from "zod";
import { fail } from "./errors";

export async function body<T>(event: H3Event, schema: ZodType<T>): Promise<T> {
  const type = getRequestHeader(event, "content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) fail(415, "Send JSON.");
  let raw: unknown;
  try {
    raw = await readBody(event);
  } catch {
    fail(400, "That request could not be read.");
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fields: Record<string, string> = {};
    for (const i of r.error.issues) {
      const key = i.path.join(".") || "_";
      if (!fields[key]) fields[key] = i.message;
    }
    fail(422, Object.values(fields)[0] ?? "Check the form.", { fields });
  }
  return r.data;
}

export function query<T>(event: H3Event, schema: ZodType<T>): T {
  const r = schema.safeParse(getQuery(event));
  if (!r.success) {
    const fields: Record<string, string> = {};
    for (const i of r.error.issues) fields[i.path.join(".") || "_"] = i.message;
    fail(422, Object.values(fields)[0] ?? "Check the request.", { fields });
  }
  return r.data;
}

export function clientIp(event: H3Event): string {
  const trust = ["1", "true", "yes"].includes((process.env.TRUST_PROXY ?? "").toLowerCase());
  return getRequestIP(event, { xForwardedFor: trust }) ?? "unknown";
}

export function page(event: H3Event, max = 100): { limit: number; offset: number } {
  const q = getQuery(event);
  const limit = Math.min(max, Math.max(1, Number(q.limit) || 50));
  const offset = Math.max(0, Number(q.offset) || 0);
  return { limit, offset };
}
