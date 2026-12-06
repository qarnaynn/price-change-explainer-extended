import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { runImport } from "../../legacy/import";
import { BadFile } from "../../legacy/parse";
import { actorOf, requestId, requireCan } from "../../utils/auth";
import { config } from "../../utils/config";
import { fail } from "../../utils/errors";

export default defineEventHandler(async (event) => {
  const admin = requireCan(event, "legacy.import");
  const cfg = config();
  if (!cfg.legacyExportDir) fail(409, "LEGACY_EXPORT_DIR is not set on the server.");
  try {
    const r = await runImport(getDb(), cfg.legacyExportDir, cfg.legacyCompanyDir, actorOf(admin), requestId(event));
    return { runId: r.runId, summary: r.summary, issues: r.issues.slice(0, 50) };
  } catch (e) {
    if (e instanceof BadFile) fail(422, e.message);
    throw e;
  }
});
