import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "../db";
import { loadAllPriceLists } from "../legacy/pricelists";
import { matchVendor, type VendorMap } from "../legacy/vendors";
import { SYSTEM_ACTOR } from "../utils/audit";
import { config } from "../utils/config";
import { toSessionUser } from "../utils/auth";
import { log } from "../utils/log";
import { createSubmission, decideSubmission, type SubmissionRow } from "./submissions";
import { createUser } from "./users";
import { randomPassword } from "../utils/auth";
import { findPriceListDir } from "./paths";
import { reasonProblem } from "../../shared/utils/validation";

export async function seedDemo(db: Db): Promise<{ accounts: string[]; submissions: number }> {
  const cfg = config();
  if ((db.prepare("SELECT COUNT(*) n FROM submissions").get() as { n: number }).n > 0) return { accounts: [], submissions: 0 };
  const dir = cfg.legacyCompanyDir ? findPriceListDir(cfg.legacyCompanyDir) : null;
  if (!dir) {
    log("warn", "demo seed skipped: price_lists folder not found");
    return { accounts: [], submissions: 0 };
  }
  const { rows } = await loadAllPriceLists(dir);
  const vendors: VendorMap = new Map((db.prepare("SELECT lifnr, name FROM suppliers").all() as { lifnr: string; name: string }[]).map((s) => [s.lifnr, { name: s.name }]));
  const quotes: { matnr: string; lifnr: string; price: string; currency: string; per: number; reason: string; date: string }[] = [];
  for (const r of rows) {
    if (!r.date || !r.date.startsWith("2027-") || !r.price || !r.currency || !r.remark) continue;
    const links = (db.prepare("SELECT lifnr FROM item_suppliers WHERE matnr = ?").all(r.part) as { lifnr: string }[]).map((l) => l.lifnr);
    const m = matchVendor(r.supplierRaw, vendors, links);
    if (!m.lifnr || m.note) continue;
    const cond = db.prepare("SELECT per FROM sap_conditions WHERE matnr = ? AND lifnr = ? ORDER BY valid_from DESC LIMIT 1").get(r.part, m.lifnr) as { per: number } | undefined;
    const reason = r.remark.length >= 10 ? r.remark : `${r.remark} (2027 price list)`;
    if (reasonProblem(reason)) continue;
    quotes.push({ matnr: r.part, lifnr: m.lifnr, price: r.price.toFixed(), currency: r.currency, per: cond?.per ?? 1, reason, date: r.date });
  }
  const accounts: string[] = [];
  const lines: string[] = ["Demo accounts. Fake names and random passwords made at first start. Not for production.", ""];
  const users = new Map<string, ReturnType<typeof toSessionUser>>();
  const makeUser = (username: string, displayName: string, role: "supplier" | "item_manager" | "procurement" | "admin", lifnr?: string) => {
    const password = randomPassword();
    const created = createUser(db, SYSTEM_ACTOR, { username, displayName, role, lifnr, contactEmail: undefined } as never, null, { password, mustChange: false });
    accounts.push(username);
    lines.push(`${username.padEnd(26)} ${password}   (${role}${lifnr ? ", " + lifnr : ""})`);
    return toSessionUser({ id: created.id, username, display_name: displayName, role, lifnr: lifnr ?? null, password_hash: "", must_change_password: 0, active: 1, failed_logins: 0, locked_until: null });
  };
  const manager = makeUser("demo.itemmanager", "Demo Item Manager", "item_manager");
  makeUser("demo.procurement", "Demo Procurement", "procurement");
  for (const lifnr of [...new Set(quotes.map((q) => q.lifnr))].sort()) {
    const name = (db.prepare("SELECT name FROM suppliers WHERE lifnr = ?").get(lifnr) as { name: string }).name;
    users.set(lifnr, makeUser(`supplier.${lifnr.replace(/^0+/, "")}`, `${name} (demo)`, "supplier", lifnr));
  }
  let made = 0;
  let i = 0;
  const decided: { id: number; flagged: boolean }[] = [];
  for (const q of quotes.sort((a, b) => a.matnr.localeCompare(b.matnr) || a.lifnr.localeCompare(b.lifnr))) {
    try {
      const { submission } = createSubmission(db, users.get(q.lifnr)!, { matnr: q.matnr, price: q.price, currency: q.currency, per: q.per, effectiveDate: q.date, reason: q.reason, idempotencyKey: `demo-${q.matnr}-${q.lifnr}` }, null);
      made += 1;
      decided.push({ id: submission.id, flagged: (JSON.parse((submission as SubmissionRow).flags) as string[]).length > 0 });
    } catch (e) {
      log("warn", "demo submission skipped", { matnr: q.matnr, lifnr: q.lifnr, error: e instanceof Error ? e.message : String(e) });
    }
  }
  for (const d of decided) {
    i += 1;
    if (d.flagged || i % 4 === 0) continue;
    if (i % 9 === 5) decideSubmission(db, manager, d.id, "rejected", "Please send a quote with a cost breakdown; this does not match the contract.", null);
    else decideSubmission(db, manager, d.id, "approved", "", null);
  }
  mkdirSync(cfg.dataDir, { recursive: true });
  const file = join(cfg.dataDir, "demo_accounts.txt");
  writeFileSync(file, lines.join("\n") + "\n", { mode: 0o600 });
  log("warn", "demo accounts created", { file, accounts: accounts.length, submissions: made });
  return { accounts, submissions: made };
}

export function demoFileExists(): boolean {
  return existsSync(join(config().dataDir, "demo_accounts.txt"));
}
