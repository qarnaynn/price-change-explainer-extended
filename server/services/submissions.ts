import type { Db } from "../db";
import { audit } from "../utils/audit";
import type { SessionUser } from "../utils/auth";
import { actorOf } from "../utils/auth";
import { config } from "../utils/config";
import { addDays, nowIso, todayIn } from "../utils/dates";
import { fail } from "../utils/errors";
import { dec, fixed } from "../utils/money";
import type { SubmissionInput } from "../utils/schemas";
import { myrPerUnit, rateOn } from "./costing";
import { notifyUsers, supplierUsers, usersWithRole } from "./notify";

export type SubmissionRow = {
  id: number;
  matnr: string;
  lifnr: string;
  user_id: number | null;
  price: string;
  currency: string;
  per: number;
  effective_date: string;
  reason: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  flags: string;
  baseline_price: string | null;
  baseline_currency: string | null;
  baseline_per: number | null;
  baseline_source: string | null;
  change_pct: string | null;
  created_at: string;
  source: string;
  decided_by: number | null;
  decided_at: string | null;
  decision_note: string | null;
  exported_at: string | null;
  export_id: number | null;
  sap_confirmed_at: string | null;
};

export type Baseline = { price: string; currency: string; per: number; source: string } | null;

export function baselineFor(db: Db, matnr: string, lifnr: string, date: string): Baseline {
  const sub = db
    .prepare("SELECT price, currency, per, id FROM submissions WHERE matnr = ? AND lifnr = ? AND status = 'approved' AND effective_date <= ? ORDER BY effective_date DESC, id DESC LIMIT 1")
    .get(matnr, lifnr, date) as { price: string; currency: string; per: number; id: number } | undefined;
  const cond = db
    .prepare("SELECT price, currency, per, valid_from FROM sap_conditions WHERE matnr = ? AND lifnr = ? AND valid_from <= ? ORDER BY valid_from DESC LIMIT 1")
    .get(matnr, lifnr, date) as { price: string; currency: string; per: number; valid_from: string } | undefined;
  const subDate = sub ? (db.prepare("SELECT effective_date FROM submissions WHERE id = ?").get(sub.id) as { effective_date: string }).effective_date : null;
  if (sub && (!cond || subDate! >= cond.valid_from)) return { price: sub.price, currency: sub.currency, per: sub.per, source: `submission #${sub.id}` };
  if (cond) return { price: cond.price, currency: cond.currency, per: cond.per, source: `SAP price from ${cond.valid_from}` };
  return null;
}

export function changePercent(db: Db, input: { price: string; currency: string; per: number }, base: Baseline, date: string): string | null {
  if (!base) return null;
  const r1 = rateOn(db, input.currency, date);
  const r0 = rateOn(db, base.currency, date);
  if (!r1 || !r0) return null;
  const now = myrPerUnit(dec(input.price), input.per, r1);
  const was = myrPerUnit(dec(base.price), base.per, r0);
  if (was.isZero()) return null;
  return fixed(now.minus(was).div(was).times(100), 2);
}

export function createSubmission(db: Db, user: SessionUser, input: SubmissionInput, requestId: string | null): { submission: SubmissionRow; duplicate: boolean } {
  if (user.role !== "supplier" || !user.lifnr) fail(403, "Only suppliers can submit prices.");
  const lifnr = user.lifnr;
  const existing = db.prepare("SELECT * FROM submissions WHERE idempotency_key = ?").get(input.idempotencyKey) as SubmissionRow | undefined;
  if (existing) {
    if (existing.user_id !== user.id) fail(409, "This form was already used.");
    return { submission: existing, duplicate: true };
  }
  const link = db.prepare("SELECT in_sap FROM item_suppliers WHERE matnr = ? AND lifnr = ?").get(input.matnr, lifnr) as { in_sap: number } | undefined;
  if (!link) fail(404, "That item is not on your supplier list.");
  const known = input.currency === "MYR" || db.prepare("SELECT 1 FROM fx_rates WHERE currency = ? LIMIT 1").get(input.currency);
  if (!known) fail(422, `We have no exchange rate for ${input.currency}. Ask the item manager to add it first.`, { field: "currency" });
  const today = todayIn();
  if (input.effectiveDate < today) fail(422, "The effective date cannot be in the past.", { field: "effectiveDate" });
  if (input.effectiveDate > addDays(today, 730)) fail(422, "The effective date is too far ahead (2 years at most).", { field: "effectiveDate" });
  const pending = db.prepare("SELECT id FROM submissions WHERE matnr = ? AND lifnr = ? AND status = 'pending'").get(input.matnr, lifnr) as { id: number } | undefined;
  if (pending) fail(409, `You already have submission #${pending.id} waiting for this item. Withdraw it first if you want to change it.`);

  const item = db.prepare("SELECT in_sap, description FROM items WHERE matnr = ?").get(input.matnr) as { in_sap: number; description: string };
  const supplier = db.prepare("SELECT in_sap, name FROM suppliers WHERE lifnr = ?").get(lifnr) as { in_sap: number; name: string };
  const base = baselineFor(db, input.matnr, lifnr, input.effectiveDate);
  const pct = changePercent(db, input, base, input.effectiveDate);
  const flags: string[] = [];
  if (pct !== null && Math.abs(Number(pct)) > config().largeChangePct) flags.push("large_change");
  if (!base) flags.push("no_baseline");
  else if (pct === null) flags.push("cannot_compare");
  if (base && base.currency !== input.currency) flags.push("currency_changed");
  if (!item.in_sap || !supplier.in_sap || !link.in_sap) flags.push("not_in_sap");

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO submissions (matnr, lifnr, user_id, price, currency, per, effective_date, reason, flags, baseline_price, baseline_currency, baseline_per, baseline_source, change_pct, created_at, source, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'web', ?)`,
      )
      .run(input.matnr, lifnr, user.id, input.price, input.currency, input.per, input.effectiveDate, input.reason.trim().replace(/\s+/g, " "), JSON.stringify(flags), base?.price ?? null, base?.currency ?? null, base?.per ?? null, base?.source ?? null, pct, nowIso(), input.idempotencyKey);
    const id = Number(info.lastInsertRowid);
    audit(db, {
      actor: actorOf(user),
      action: "submission.create",
      targetType: "submission",
      targetId: id,
      oldValue: base,
      newValue: { matnr: input.matnr, lifnr, price: input.price, currency: input.currency, per: input.per, effectiveDate: input.effectiveDate, changePct: pct, flags },
      reason: input.reason,
      requestId,
    });
    notifyUsers(db, usersWithRole(db, "item_manager"), `New price submission #${id} from ${supplier.name} for ${item.description}${flags.length ? " (needs attention: " + flags.join(", ") + ")" : ""}.`);
    return id;
  });
  const id = tx();
  return { submission: db.prepare("SELECT * FROM submissions WHERE id = ?").get(id) as SubmissionRow, duplicate: false };
}

export function withdrawSubmission(db: Db, user: SessionUser, id: number, requestId: string | null): SubmissionRow {
  const row = db.prepare("SELECT * FROM submissions WHERE id = ? AND lifnr = ?").get(id, user.lifnr ?? "") as SubmissionRow | undefined;
  if (!row || user.role !== "supplier") fail(404, "Submission not found.");
  if (row.status !== "pending") fail(409, `Submission #${id} is already ${row.status}.`);
  db.transaction(() => {
    db.prepare("UPDATE submissions SET status = 'withdrawn', decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'").run(user.id, nowIso(), id);
    audit(db, { actor: actorOf(user), action: "submission.withdraw", targetType: "submission", targetId: id, oldValue: { status: "pending" }, newValue: { status: "withdrawn" }, requestId });
  })();
  return db.prepare("SELECT * FROM submissions WHERE id = ?").get(id) as SubmissionRow;
}

export function decideSubmission(db: Db, user: SessionUser, id: number, decision: "approved" | "rejected", note: string, requestId: string | null): SubmissionRow {
  if (user.role !== "item_manager") fail(403, "Only the item manager can decide.");
  const row = db.prepare("SELECT * FROM submissions WHERE id = ?").get(id) as SubmissionRow | undefined;
  if (!row) fail(404, "Submission not found.");
  if (row.status !== "pending") fail(409, `Submission #${id} is already ${row.status}.`);
  const flags = JSON.parse(row.flags) as string[];
  const needsNote = flags.some((f) => f === "large_change" || f === "not_in_sap");
  if (decision === "approved" && needsNote && note.trim().length < 10) {
    fail(422, "This submission is flagged. Write a short note on why you are approving it.", { field: "note" });
  }
  const item = db.prepare("SELECT description FROM items WHERE matnr = ?").get(row.matnr) as { description: string };
  db.transaction(() => {
    const info = db.prepare("UPDATE submissions SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ? AND status = 'pending'").run(decision, user.id, nowIso(), note.trim() || null, id);
    if (info.changes !== 1) fail(409, `Submission #${id} was just decided by someone else.`);
    audit(db, { actor: actorOf(user), action: decision === "approved" ? "submission.approve" : "submission.reject", targetType: "submission", targetId: id, oldValue: { status: "pending" }, newValue: { status: decision }, reason: note.trim() || null, requestId });
    if (decision === "approved") {
      audit(db, {
        actor: actorOf(user),
        action: "price.change",
        targetType: "item_price",
        targetId: `${row.matnr}/${row.lifnr}`,
        oldValue: row.baseline_price ? { price: row.baseline_price, currency: row.baseline_currency, per: row.baseline_per, source: row.baseline_source } : null,
        newValue: { price: row.price, currency: row.currency, per: row.per, effectiveDate: row.effective_date, submission: id },
        reason: row.reason,
        requestId,
      });
    }
    notifyUsers(db, supplierUsers(db, row.lifnr), `Your submission #${id} for ${item.description} was ${decision}${note.trim() ? ": " + note.trim() : "."}`);
  })();
  return db.prepare("SELECT * FROM submissions WHERE id = ?").get(id) as SubmissionRow;
}

export function presentSubmission(db: Db, r: SubmissionRow, today: string = todayIn()) {
  const item = db.prepare("SELECT description FROM items WHERE matnr = ?").get(r.matnr) as { description: string } | undefined;
  const sup = db.prepare("SELECT name FROM suppliers WHERE lifnr = ?").get(r.lifnr) as { name: string } | undefined;
  const who = r.user_id ? (db.prepare("SELECT display_name FROM users WHERE id = ?").get(r.user_id) as { display_name: string } | undefined) : undefined;
  const decider = r.decided_by ? (db.prepare("SELECT display_name FROM users WHERE id = ?").get(r.decided_by) as { display_name: string } | undefined) : undefined;
  let stage: string = r.status;
  if (r.status === "approved") {
    if (r.sap_confirmed_at) stage = "in SAP";
    else if (r.effective_date > today) stage = "approved, starts " + r.effective_date;
    else stage = "approved, in effect";
  }
  return {
    id: r.id,
    matnr: r.matnr,
    itemDescription: item?.description ?? r.matnr,
    lifnr: r.lifnr,
    supplierName: sup?.name ?? r.lifnr,
    submittedBy: who?.display_name ?? (r.source === "import" ? "imported" : "unknown"),
    price: r.price,
    currency: r.currency,
    per: r.per,
    effectiveDate: r.effective_date,
    reason: r.reason,
    status: r.status,
    stage,
    flags: JSON.parse(r.flags) as string[],
    baseline: r.baseline_price ? { price: r.baseline_price, currency: r.baseline_currency, per: r.baseline_per, source: r.baseline_source } : null,
    changePct: r.change_pct,
    createdAt: r.created_at,
    decidedBy: decider?.display_name ?? null,
    decidedAt: r.decided_at,
    decisionNote: r.decision_note,
    exportedAt: r.exported_at,
    sapConfirmedAt: r.sap_confirmed_at,
  };
}
