import type { Db } from "../db";
import { fail } from "../utils/errors";
import { Decimal, dec, fixed } from "../utils/money";
import { itemUnitCost, lineValue, type Offer } from "./costing";

export type SubmissionNote = {
  id: number;
  lifnr: string;
  supplier: string;
  price: string;
  currency: string;
  per: number;
  effectiveDate: string;
  submittedAt: string;
  reason: string;
  status: string;
};

export type RecostLine = {
  itemNo: string;
  matnr: string;
  description: string;
  qty: string;
  uom: string;
  sapUnit: string | null;
  sapValue: string | null;
  oldUnit: string | null;
  oldValue: string | null;
  newUnit: string;
  newValue: string;
  offers: Offer[];
  deltaVsSap: string | null;
  deltaVsOld: string | null;
  shareVsSap: string | null;
  shareVsOld: string | null;
  usesSubmission: boolean;
  submissions: SubmissionNote[];
  problems: string[];
};

export type Recost = {
  product: string;
  description: string;
  asOf: string;
  includePending: boolean;
  sapCostingDate: string | null;
  check: { ok: boolean; total: number; matched: number; mismatches: { matnr: string; ours: string; sap: string }[] };
  applied: boolean;
  totals: {
    sap: string | null;
    old: string | null;
    oldCostingDate: string | null;
    recosted: string;
    deltaVsSap: string | null;
    deltaVsOld: string | null;
  };
  lines: RecostLine[];
};

function pct(delta: Decimal, total: Decimal): string | null {
  if (total.isZero()) return null;
  return fixed(delta.div(total).times(100), 1);
}

export function submissionsAffecting(db: Db, matnr: string, asOf: string, includePending: boolean): SubmissionNote[] {
  const statuses = includePending ? ["approved", "pending"] : ["approved"];
  return (
    db
      .prepare(
        `SELECT s.id, s.lifnr, p.name AS supplier, s.price, s.currency, s.per, s.effective_date, s.created_at, s.reason, s.status
         FROM submissions s JOIN suppliers p ON p.lifnr = s.lifnr
         WHERE s.matnr = ? AND s.status IN (${statuses.map(() => "?").join(",")}) AND s.effective_date <= ?
         ORDER BY s.effective_date DESC, s.id DESC LIMIT 10`,
      )
      .all(matnr, ...statuses, asOf) as {
      id: number;
      lifnr: string;
      supplier: string;
      price: string;
      currency: string;
      per: number;
      effective_date: string;
      created_at: string;
      reason: string;
      status: string;
    }[]
  ).map((r) => ({ id: r.id, lifnr: r.lifnr, supplier: r.supplier, price: r.price, currency: r.currency, per: r.per, effectiveDate: r.effective_date, submittedAt: r.created_at, reason: r.reason, status: r.status }));
}

export function recostProduct(db: Db, product: string, asOf: string, opts: { includePending?: boolean } = {}): Recost {
  const prod = db.prepare("SELECT matnr, description FROM products WHERE matnr = ?").get(product) as { matnr: string; description: string } | undefined;
  if (!prod) fail(404, "Product not found.");
  const includePending = Boolean(opts.includePending);
  const bom = db.prepare("SELECT item_no, matnr, description, qty, uom FROM bom_lines WHERE product = ? ORDER BY item_no").all(product) as {
    item_no: string;
    matnr: string;
    description: string;
    qty: string;
    uom: string;
  }[];
  const sapRows = new Map((db.prepare("SELECT item_no, unit_cost, value FROM sap_costed WHERE product = ?").all(product) as { item_no: string; unit_cost: string; value: string }[]).map((r) => [r.item_no, r]));
  const sapTotalRow = db.prepare("SELECT total, costing_date FROM sap_costed_totals WHERE product = ?").get(product) as { total: string; costing_date: string } | undefined;
  const oldRows = new Map((db.prepare("SELECT matnr, unit_cost, value FROM old_bom_lines WHERE product = ?").all(product) as { matnr: string; unit_cost: string; value: string }[]).map((r) => [r.matnr, r]));
  const oldTotal = db.prepare("SELECT material_total, costing_date FROM old_bom_totals WHERE product = ?").get(product) as { material_total: string; costing_date: string | null } | undefined;
  const costingDate = sapTotalRow?.costing_date ?? null;

  const mismatches: { matnr: string; ours: string; sap: string }[] = [];
  let matched = 0;
  if (costingDate) {
    for (const b of bom) {
      const sap = sapRows.get(b.item_no);
      if (!sap) continue;
      const base = itemUnitCost(db, b.matnr, costingDate, { useSubmissions: false });
      const unit = base.unit.toFixed(5);
      const value = lineValue(dec(b.qty), base.unit).toFixed(4);
      if (unit === sap.unit_cost && value === sap.value) matched += 1;
      else mismatches.push({ matnr: b.matnr, ours: `${unit} / ${value}`, sap: `${sap.unit_cost} / ${sap.value}` });
    }
  }
  const checkTotal = bom.filter((b) => sapRows.has(b.item_no)).length;
  const ok = Boolean(costingDate) && checkTotal > 0 && mismatches.length === 0;

  const lines: RecostLine[] = [];
  let newTotal = dec(0);
  for (const b of bom) {
    const cost = itemUnitCost(db, b.matnr, asOf, { includePending, useSubmissions: ok });
    const value = lineValue(dec(b.qty), cost.unit);
    newTotal = newTotal.plus(value);
    const sap = sapRows.get(b.item_no);
    const old = oldRows.get(b.matnr);
    const used = cost.offers.filter((o) => o.source === "submission");
    lines.push({
      itemNo: b.item_no,
      matnr: b.matnr,
      description: b.description,
      qty: b.qty,
      uom: b.uom,
      sapUnit: sap?.unit_cost ?? null,
      sapValue: sap?.value ?? null,
      oldUnit: old?.unit_cost ?? null,
      oldValue: old?.value ?? null,
      newUnit: cost.unit.toFixed(5),
      newValue: value.toFixed(4),
      offers: cost.offers,
      deltaVsSap: sap ? value.minus(sap.value).toFixed(4) : null,
      deltaVsOld: old ? value.minus(old.value).toFixed(4) : null,
      shareVsSap: null,
      shareVsOld: null,
      usesSubmission: used.length > 0,
      submissions: ok ? submissionsAffecting(db, b.matnr, asOf, includePending) : [],
      problems: cost.problems,
    });
  }
  const sapTotal = sapTotalRow ? dec(sapTotalRow.total) : null;
  const oldTot = oldTotal ? dec(oldTotal.material_total) : null;
  const dSap = sapTotal ? newTotal.minus(sapTotal) : null;
  const dOld = oldTot ? newTotal.minus(oldTot) : null;
  for (const l of lines) {
    if (dSap && l.deltaVsSap !== null) l.shareVsSap = pct(dec(l.deltaVsSap), dSap);
    if (dOld && l.deltaVsOld !== null) l.shareVsOld = pct(dec(l.deltaVsOld), dOld);
  }
  return {
    product,
    description: prod.description,
    asOf,
    includePending,
    sapCostingDate: costingDate,
    check: { ok, total: checkTotal, matched, mismatches },
    applied: ok,
    totals: {
      sap: sapTotal ? sapTotal.toFixed(4) : null,
      old: oldTot ? oldTot.toFixed(4) : null,
      oldCostingDate: oldTotal?.costing_date ?? null,
      recosted: newTotal.toFixed(4),
      deltaVsSap: dSap ? dSap.toFixed(4) : null,
      deltaVsOld: dOld ? dOld.toFixed(4) : null,
    },
    lines,
  };
}
