import type { Db } from "../db";
import { Decimal, dec, fixed, plain } from "../utils/money";

export type Offer = {
  lifnr: string;
  supplierName: string;
  price: string;
  currency: string;
  per: number;
  rate: string | null;
  myrPerUnit: string | null;
  source: "sap" | "submission";
  submissionId: number | null;
  validFrom: string;
};

export function rateOn(db: Db, currency: string, date: string): Decimal | null {
  if (currency === "MYR") return dec(1);
  const r = db.prepare("SELECT rate FROM fx_rates WHERE currency = ? AND valid_from <= ? ORDER BY valid_from DESC LIMIT 1").get(currency, date) as { rate: string } | undefined;
  return r ? dec(r.rate) : null;
}

export function myrPerUnit(price: Decimal, per: number, rate: Decimal): Decimal {
  return price.div(per).times(rate);
}

export function unitCost(parts: { price: string; per: number; rate: string }[]): Decimal {
  if (!parts.length) return dec(0);
  const sum = parts.reduce((a, p) => a + (Number(p.price) / p.per) * Number(p.rate), 0);
  return dec((sum / parts.length).toFixed(5));
}

export function lineValue(qty: Decimal, unit: Decimal): Decimal {
  return dec((Number(qty) * Number(unit)).toFixed(4));
}

type SubRow = { id: number; lifnr: string; price: string; currency: string; per: number; effective_date: string; status: string };
type CondRow = { lifnr: string; price: string; currency: string; per: number; valid_from: string };

export type OfferOptions = { includePending?: boolean; useSubmissions?: boolean };

export function offersFor(db: Db, matnr: string, asOf: string, opts: OfferOptions = {}): { offers: Offer[]; problems: string[] } {
  const useSubs = opts.useSubmissions !== false;
  const statuses = opts.includePending ? ["approved", "pending"] : ["approved"];
  const suppliers = new Set<string>(
    (db.prepare("SELECT lifnr FROM sap_conditions WHERE matnr = ? UNION SELECT lifnr FROM item_suppliers WHERE matnr = ?").all(matnr, matnr) as { lifnr: string }[]).map((r) => r.lifnr),
  );
  const offers: Offer[] = [];
  const problems: string[] = [];
  for (const lifnr of [...suppliers].sort()) {
    const cond = db
      .prepare("SELECT lifnr, price, currency, per, valid_from FROM sap_conditions WHERE matnr = ? AND lifnr = ? AND valid_from <= ? AND valid_to >= ? ORDER BY valid_from DESC LIMIT 1")
      .get(matnr, lifnr, asOf, asOf) as CondRow | undefined;
    let sub: SubRow | undefined;
    if (useSubs) {
      sub = db
        .prepare(
          `SELECT id, lifnr, price, currency, per, effective_date, status FROM submissions
           WHERE matnr = ? AND lifnr = ? AND status IN (${statuses.map(() => "?").join(",")}) AND effective_date <= ?
           ORDER BY effective_date DESC, id DESC LIMIT 1`,
        )
        .get(matnr, lifnr, ...statuses, asOf) as SubRow | undefined;
    }
    const takeSub = sub && (!cond || sub.effective_date >= cond.valid_from);
    const chosen = takeSub ? sub! : cond;
    if (!chosen) continue;
    const validFrom = takeSub ? sub!.effective_date : cond!.valid_from;
    const rate = rateOn(db, chosen.currency, asOf);
    const name = (db.prepare("SELECT name FROM suppliers WHERE lifnr = ?").get(lifnr) as { name: string } | undefined)?.name ?? lifnr;
    if (!rate) problems.push(`no exchange rate for ${chosen.currency} on ${asOf} (item ${matnr}, supplier ${lifnr})`);
    offers.push({
      lifnr,
      supplierName: name,
      price: chosen.price,
      currency: chosen.currency,
      per: chosen.per,
      rate: rate ? plain(rate) : null,
      myrPerUnit: rate ? plain(myrPerUnit(dec(chosen.price), chosen.per, rate)) : null,
      source: takeSub ? "submission" : "sap",
      submissionId: takeSub ? sub!.id : null,
      validFrom,
    });
  }
  return { offers, problems };
}

export function costOffers(offers: Offer[]): Decimal {
  return unitCost(offers.filter((o) => o.rate !== null).map((o) => ({ price: o.price, per: o.per, rate: o.rate! })));
}

export function itemUnitCost(db: Db, matnr: string, asOf: string, opts: OfferOptions = {}) {
  const { offers, problems } = offersFor(db, matnr, asOf, opts);
  return { offers, problems, unit: costOffers(offers) };
}

export { fixed };
