import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { aiConfigured, aiSpentToday } from "../../services/ai";
import { listBackups } from "../../services/backup";
import { requireCan } from "../../utils/auth";
import { config } from "../../utils/config";
import { verifyAudit } from "../../utils/audit";

export default defineEventHandler((event) => {
  requireCan(event, "audit.read");
  const db = getDb();
  const cfg = config();
  const run = db.prepare("SELECT id, ts, actor, summary FROM import_runs ORDER BY id DESC LIMIT 1").get() as { id: number; ts: string; actor: string; summary: string } | undefined;
  const issues = run ? (db.prepare("SELECT kind, detail, ref FROM import_issues WHERE run_id = ? ORDER BY id LIMIT 100").all(run.id) as { kind: string; detail: string; ref: string | null }[]) : [];
  const counts = db.prepare("SELECT status, COUNT(*) n FROM submissions GROUP BY status").all() as { status: string; n: number }[];
  return {
    import: run ? { id: run.id, ts: run.ts, actor: run.actor, summary: JSON.parse(run.summary), issues } : null,
    importConfigured: Boolean(cfg.legacyExportDir),
    submissions: Object.fromEntries(counts.map((c) => [c.status, c.n])),
    audit: verifyAudit(db),
    ai: { configured: aiConfigured(), model: cfg.llmModel, spentTodayUsd: Number(aiSpentToday(db).toFixed(6)), dailyCapUsd: cfg.aiDailyCapUsd, perUserPerHour: cfg.aiUserPerHour },
    backups: listBackups(),
    settings: { timezone: cfg.timezone, largeChangePct: cfg.largeChangePct, cookieSecure: cfg.cookieSecure, sessionTtlHours: cfg.sessionTtlHours },
  };
});
