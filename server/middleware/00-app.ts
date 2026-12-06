import { randomUUID } from "node:crypto";
import { defineEventHandler, getRequestHeader, getRequestURL, setHeader, setResponseStatus } from "h3";
import { config } from "../utils/config";
import { currentUser } from "../utils/auth";
import { clientIp } from "../utils/http";
import { log } from "../utils/log";
import { hit } from "../utils/ratelimit";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function reply(event: Parameters<Parameters<typeof defineEventHandler>[0]>[0], status: number, message: string, extra: Record<string, string> = {}) {
  setResponseStatus(event, status);
  setHeader(event, "content-type", "application/json; charset=utf-8");
  for (const [k, v] of Object.entries(extra)) setHeader(event, k, v);
  return { statusCode: status, statusMessage: message, message };
}

export default defineEventHandler((event) => {
  const cfg = config();
  const started = Date.now();
  const rid = randomUUID();
  (event.context as { requestId?: string }).requestId = rid;
  setHeader(event, "x-request-id", rid);

  setHeader(event, "x-content-type-options", "nosniff");
  setHeader(event, "x-frame-options", "DENY");
  setHeader(event, "referrer-policy", "no-referrer");
  setHeader(event, "cross-origin-opener-policy", "same-origin");
  setHeader(event, "cross-origin-resource-policy", "same-origin");
  setHeader(event, "permissions-policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if (cfg.cookieSecure) setHeader(event, "strict-transport-security", "max-age=31536000; includeSubDomains");

  const url = getRequestURL(event);
  const isApi = url.pathname.startsWith("/api/");
  setHeader(event, "content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");

  event.node.res.on("finish", () => {
    const user = (event.context as { user?: { id: number; role: string } | null }).user;
    log(event.node.res.statusCode >= 500 ? "error" : "info", "request", {
      requestId: rid,
      method: event.method,
      path: url.pathname,
      status: event.node.res.statusCode,
      ms: Date.now() - started,
      userId: user?.id ?? null,
      role: user?.role ?? null,
    });
  });

  if (!isApi) return;
  setHeader(event, "cache-control", "no-store");

  const ip = clientIp(event);
  const user = currentUser(event);
  if (!user) {
    const ipLimit = hit(`ip:${ip}`, cfg.ipRatePerMinute, 60000);
    if (!ipLimit.ok) return reply(event, 429, "Too many requests. Slow down and try again.", { "retry-after": String(ipLimit.retryAfter) });
  } else {
    const userLimit = hit(`user:${user.id}`, cfg.userRatePerMinute, 60000);
    if (!userLimit.ok) return reply(event, 429, "Too many requests. Slow down and try again.", { "retry-after": String(userLimit.retryAfter) });
  }

  if (MUTATING.has(event.method)) {
    const len = getRequestHeader(event, "content-length");
    if (getRequestHeader(event, "transfer-encoding")) return reply(event, 411, "Send a Content-Length header.");
    if (len !== undefined && Number(len) > cfg.maxBodyBytes) return reply(event, 413, "That request is too large.");
    if (getRequestHeader(event, "x-requested-with") !== "XMLHttpRequest") return reply(event, 403, "Request not allowed.");
    const origin = getRequestHeader(event, "origin");
    if (origin) {
      try {
        if (new URL(origin).host !== getRequestHeader(event, "host")) return reply(event, 403, "Request not allowed.");
      } catch {
        return reply(event, 403, "Request not allowed.");
      }
    }
  }
});
