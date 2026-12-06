import { defineEventHandler, setResponseStatus } from "h3";
import { getDb } from "../db";
import { aiConfigured } from "../services/ai";
import { isReady } from "../utils/ready";

const started = Date.now();

export default defineEventHandler((event) => {
  let dbOk: boolean;
  let migrations = 0;
  try {
    const db = getDb();
    db.prepare("SELECT 1").get();
    migrations = (db.prepare("SELECT COUNT(*) n FROM schema_migrations").get() as { n: number }).n;
    dbOk = true;
  } catch {
    dbOk = false;
  }
  const up = dbOk && isReady();
  if (!up) setResponseStatus(event, 503);
  return {
    status: up ? "ok" : dbOk ? "starting" : "down",
    version: process.env.APP_VERSION ?? "1.0.0",
    uptimeSeconds: Math.round((Date.now() - started) / 1000),
    database: { ok: dbOk, migrations },
    ai: { configured: aiConfigured() },
  };
});
