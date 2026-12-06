import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { login, requestId, setSessionCookie } from "../../utils/auth";
import { config } from "../../utils/config";
import { fail } from "../../utils/errors";
import { body, clientIp } from "../../utils/http";
import { hit } from "../../utils/ratelimit";
import { loginSchema } from "../../utils/schemas";

const MESSAGE = "Sign-in failed. Check your username and password, or try again in a few minutes.";

export default defineEventHandler(async (event) => {
  const input = await body(event, loginSchema);
  const ip = hit(`login-ip:${clientIp(event)}`, config().loginRatePerMinute, 60000);
  const who = hit(`login-user:${input.username.toLowerCase()}`, 10, 60000);
  if (!ip.ok || !who.ok) fail(429, "Too many sign-in attempts. Wait a minute and try again.", { retryAfter: Math.max(ip.retryAfter, who.retryAfter) });
  const result = login(getDb(), input.username, input.password, requestId(event));
  if (!result.ok) fail(401, MESSAGE);
  setSessionCookie(event, result.token);
  return { user: result.user };
});
