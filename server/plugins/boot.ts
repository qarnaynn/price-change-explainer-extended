import { defineNitroPlugin } from "nitropack/runtime";
import { closeDb, getDb } from "../db";
import { runImport } from "../legacy/import";
import { seedDemo } from "../services/demo";
import { anonymiseOldAccounts, bootstrapAdmin } from "../services/users";
import { SYSTEM_ACTOR } from "../utils/audit";
import { dropExpiredSessions } from "../utils/auth";
import { config } from "../utils/config";
import { markReady } from "../utils/ready";
import { log } from "../utils/log";

export default defineNitroPlugin(async (nitroApp) => {
  const cfg = config();
  const db = getDb();
  const boot = bootstrapAdmin(db);
  if (boot.created) log("info", "first administrator created from environment settings");
  else if (boot.reason) log("warn", "no administrator created", { reason: boot.reason });

  const hasData = (db.prepare("SELECT COUNT(*) n FROM products").get() as { n: number }).n > 0;
  if (!hasData && cfg.autoImport && cfg.legacyExportDir) {
    try {
      await runImport(db, cfg.legacyExportDir, cfg.legacyCompanyDir, SYSTEM_ACTOR);
    } catch (error) {
      log("error", "first import failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }
  if (cfg.seedDemo) {
    if (cfg.production) log("warn", "SEED_DEMO is on in production; turn it off for a real system");
    try {
      await seedDemo(db);
    } catch (error) {
      log("error", "demo seed failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  const timer = setInterval(() => {
    try {
      dropExpiredSessions(getDb());
      anonymiseOldAccounts(getDb());
    } catch (error) {
      log("warn", "housekeeping failed", { error: String(error) });
    }
  }, 3600000);
  timer.unref();

  nitroApp.hooks.hook("close", () => {
    clearInterval(timer);
    closeDb();
    log("info", "stopped cleanly");
  });
  markReady();
  log("info", "started", { env: cfg.production ? "production" : "development", dataDir: cfg.dataDir, timezone: cfg.timezone });
});
