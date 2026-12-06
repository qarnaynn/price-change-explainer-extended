import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { clearSessionCookie, currentUser, logout, requestId, sessionToken } from "../../utils/auth";

export default defineEventHandler((event) => {
  logout(getDb(), sessionToken(event), currentUser(event), requestId(event));
  clearSessionCookie(event);
  return { ok: true };
});
