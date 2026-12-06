import { existsSync } from "node:fs";
import { join } from "node:path";
import { findFolder } from "../services/paths";
import type { Db } from "../db";
import { audit, type Actor } from "../utils/audit";
import { nowIso } from "../utils/dates";
import { log } from "../utils/log";
import { plain } from "../utils/money";
import { loadAllOldBoms } from "./oldbom";
import { BadFile, loadBom, loadConditions, loadCosted, loadCostedTotals, loadMaterials, loadRates, loadVendors } from "./parse";
import { loadAllPriceLists } from "./pricelists";
import { matchVendor, type VendorMap } from "./vendors";

export const SAP_FILES = {
  bom: "SAP_EXPORT_BOM.csv",
  costed: "SAP_EXPORT_COSTED_BOM.csv",
  conditions: "SAP_EXPORT_PRICE_CONDITIONS.csv",
  materials: "SE16_MARA.txt",
  vendors: "SE16_LFA1.txt",
  rates: "SE16_TCURR.txt",
};

export type ImportSummary = {
  products: number;
  items: number;
  suppliers: number;
  conditions: number;
  oldBoms: number;
  exactPrices: number;
  roundedPrices: number;
  confirmedInSap: number;
  issues: number;
};

export async function runImport(db: Db, exportsDir: string, companyDir: string, actor: Actor, requestId: string | null = null): Promise<{ runId: number; summary: ImportSummary; issues: { kind: string; detail: string; ref?: string }[] }> {
  const missing = Object.values(SAP_FILES).filter((f) => !existsSync(join(exportsDir, f)));
  if (missing.length) throw new BadFile("missing SAP export files: " + missing.join(", "));

  const bom = loadBom(join(exportsDir, SAP_FILES.bom));
  const costed = loadCosted(join(exportsDir, SAP_FILES.costed));
  const { totals, costingDate } = loadCostedTotals(join(exportsDir, SAP_FILES.costed));
  const conditions = loadConditions(join(exportsDir, SAP_FILES.conditions));
  const materials = loadMaterials(join(exportsDir, SAP_FILES.materials));
  const vendors = loadVendors(join(exportsDir, SAP_FILES.vendors));
  const rates = loadRates(join(exportsDir, SAP_FILES.rates));

  const issues: { kind: string; detail: string; ref?: string }[] = [];
  const vendorMap: VendorMap = new Map(vendors.map((v) => [v.lifnr, { name: v.name }]));

  let priceRows: Awaited<ReturnType<typeof loadAllPriceLists>>["rows"] = [];
  let oldBoms = new Map<string, Awaited<ReturnType<typeof loadAllOldBoms>>["boms"] extends Map<string, infer V> ? V : never>();
  const plDir = companyDir ? findFolder(companyDir, ["price_lists", "price lists", "pricelists"]) : null;
  const obDir = companyDir ? findFolder(companyDir, ["Old Product Bom", "old_product_bom", "old bom"]) : null;
  if (plDir) {
    const r = await loadAllPriceLists(plDir);
    priceRows = r.rows;
    r.notes.forEach((n) => issues.push({ kind: "price_list", detail: n }));
  } else {
    issues.push({ kind: "price_list", detail: "price_lists folder not found; SAP prices stay rounded to 2 decimals" });
  }
  if (obDir) {
    const r = await loadAllOldBoms(obDir);
    oldBoms = r.boms;
    r.notes.forEach((n) => issues.push({ kind: "old_bom", detail: n }));
  } else {
    issues.push({ kind: "old_bom", detail: "Old Product Bom folder not found; last year's BOM is not available" });
  }

  const byKey = new Map<string, typeof priceRows>();
  for (const r of priceRows) {
    const cands = [...new Set(conditions.filter((c) => c.part === r.part).map((c) => c.lifnr))];
    const m = matchVendor(r.supplierRaw, vendorMap, cands);
    if (!m.lifnr || !r.date || !r.price) continue;
    const k = `${r.part}|${m.lifnr}|${r.date}`;
    byKey.set(k, [...(byKey.get(k) ?? []), r]);
  }

  const now = nowIso();
  let exact = 0;
  let rounded = 0;
  const known = new Set(vendors.map((v) => v.lifnr));
  const knownItems = new Set(materials.map((m) => m.matnr));

  const tx = db.transaction(() => {
    for (const t of ["bom_lines", "sap_costed", "sap_costed_totals", "sap_conditions", "fx_rates", "old_bom_lines", "old_bom_totals", "products"]) db.exec(`DELETE FROM ${t}`);

    const upSup = db.prepare(
      `INSERT INTO suppliers (lifnr, name, country, currency, in_sap, created_at) VALUES (?, ?, ?, ?, 1, ?)
       ON CONFLICT(lifnr) DO UPDATE SET name = excluded.name, country = excluded.country, currency = excluded.currency, in_sap = 1`,
    );
    for (const v of vendors) upSup.run(v.lifnr, v.name, v.country, v.currency, now);
    const upItem = db.prepare(
      `INSERT INTO items (matnr, description, uom, in_sap, created_at) VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(matnr) DO UPDATE SET description = excluded.description, uom = excluded.uom, in_sap = 1`,
    );
    for (const m of materials) upItem.run(m.matnr, m.name, m.uom, now);

    for (const r of rates) db.prepare("INSERT OR REPLACE INTO fx_rates (currency, valid_from, rate) VALUES (?, ?, ?)").run(r.currency, r.validFrom, plain(r.rate));

    const addUnknownSupplier = db.prepare("INSERT OR IGNORE INTO suppliers (lifnr, name, in_sap, created_at) VALUES (?, ?, 0, ?)");
    const addUnknownItem = db.prepare("INSERT OR IGNORE INTO items (matnr, description, in_sap, created_at) VALUES (?, ?, 0, ?)");
    const link = db.prepare(
      `INSERT INTO item_suppliers (matnr, lifnr, in_sap) VALUES (?, ?, ?)
       ON CONFLICT(matnr, lifnr) DO UPDATE SET in_sap = MAX(in_sap, excluded.in_sap)`,
    );
    const addCond = db.prepare("INSERT INTO sap_conditions (lifnr, matnr, price, currency, per, valid_from, valid_to, source_row) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const c of conditions) {
      const vendorKnown = known.has(c.lifnr);
      const itemKnown = knownItems.has(c.part);
      if (!vendorKnown) {
        addUnknownSupplier.run(c.lifnr, c.vendorName || c.lifnr, now);
        issues.push({ kind: "unknown_supplier", detail: `vendor ${c.lifnr} (${c.vendorName}) has a price in SAP but is not in the vendor master`, ref: `${SAP_FILES.conditions} row ${c.n}` });
      }
      if (!itemKnown) {
        addUnknownItem.run(c.part, c.part, now);
        issues.push({ kind: "unknown_item", detail: `item ${c.part} has a price in SAP but is not in the material master`, ref: `${SAP_FILES.conditions} row ${c.n}` });
      }
      link.run(c.part, c.lifnr, vendorKnown && itemKnown ? 1 : 0);
      const hits = byKey.get(`${c.part}|${c.lifnr}|${c.valid_from}`) ?? [];
      const hit = hits.find((h) => h.price!.minus(c.price).abs().lt("0.006"));
      let price = c.price;
      if (hit && hit.price) {
        price = hit.price;
        exact += 1;
      } else {
        rounded += 1;
        issues.push({ kind: "price_precision", detail: `SAP price ${c.part}/${c.lifnr} from ${c.valid_from} has no matching price list row; kept as exported`, ref: `${SAP_FILES.conditions} row ${c.n}` });
      }
      addCond.run(c.lifnr, c.part, plain(price), c.currency, c.per, c.valid_from, c.valid_to, c.n);
    }

    const prod = new Map<string, string>();
    for (const b of costed) prod.set(b.product, b.productName);
    for (const b of bom) if (!prod.has(b.product)) prod.set(b.product, b.productName);
    for (const [p, name] of prod) db.prepare("INSERT INTO products (matnr, description) VALUES (?, ?)").run(p, name);
    for (const b of bom) {
      if (!knownItems.has(b.part)) {
        addUnknownItem.run(b.part, b.partName || b.part, now);
        issues.push({ kind: "unknown_item", detail: `BOM component ${b.part} of product ${b.product} is not in the material master`, ref: `${SAP_FILES.bom} row ${b.n}` });
      }
      db.prepare("INSERT OR REPLACE INTO bom_lines (product, item_no, matnr, description, qty, uom) VALUES (?, ?, ?, ?, ?, ?)").run(b.product, b.itemNo, b.part, b.partName, plain(b.qty), b.uom);
    }
    for (const b of costed) db.prepare("INSERT OR REPLACE INTO sap_costed (product, item_no, matnr, unit_cost, value) VALUES (?, ?, ?, ?, ?)").run(b.product, b.itemNo, b.part, b.unitCost.toFixed(5), b.value.toFixed(4));
    for (const [p, t] of totals) db.prepare("INSERT OR REPLACE INTO sap_costed_totals (product, total, costing_date) VALUES (?, ?, ?)").run(p, t.toFixed(4), costingDate ?? now.slice(0, 10));

    for (const [p, ob] of oldBoms) {
      if (!prod.has(p)) {
        issues.push({ kind: "old_bom", detail: `old BOM file ${ob.source} is for product ${p}, which is not in the SAP export`, ref: ob.source });
        continue;
      }
      db.prepare("INSERT OR REPLACE INTO old_bom_totals (product, material_total, costing_date, source) VALUES (?, ?, ?, ?)").run(p, ob.materialTotal.toFixed(4), ob.costingDate, ob.source);
      for (const l of ob.lines) db.prepare("INSERT OR REPLACE INTO old_bom_lines (product, matnr, qty, unit_cost, value, source) VALUES (?, ?, ?, ?, ?, ?)").run(p, l.matnr, plain(l.qty), plain(l.unitCost), plain(l.value), ob.source);
    }

    const pendingConfirm = db.prepare("SELECT id, matnr, lifnr, price, currency, per, effective_date FROM submissions WHERE status = 'approved' AND exported_at IS NOT NULL AND sap_confirmed_at IS NULL").all() as {
      id: number;
      matnr: string;
      lifnr: string;
      price: string;
      currency: string;
      per: number;
      effective_date: string;
    }[];
    let confirmed = 0;
    for (const s of pendingConfirm) {
      const c = db
        .prepare("SELECT price, currency, per FROM sap_conditions WHERE matnr = ? AND lifnr = ? AND valid_from = ?")
        .get(s.matnr, s.lifnr, s.effective_date) as { price: string; currency: string; per: number } | undefined;
      if (c && c.currency === s.currency && c.per === s.per && Math.abs(Number(c.price) - Number(s.price)) < 0.006) {
        db.prepare("UPDATE submissions SET sap_confirmed_at = ? WHERE id = ?").run(now, s.id);
        audit(db, { actor, action: "submission.sap_confirmed", targetType: "submission", targetId: s.id, newValue: { effective_date: s.effective_date }, requestId });
        confirmed += 1;
      }
    }

    const summary: ImportSummary = {
      products: prod.size,
      items: (db.prepare("SELECT COUNT(*) n FROM items").get() as { n: number }).n,
      suppliers: (db.prepare("SELECT COUNT(*) n FROM suppliers").get() as { n: number }).n,
      conditions: conditions.length,
      oldBoms: oldBoms.size,
      exactPrices: exact,
      roundedPrices: rounded,
      confirmedInSap: confirmed,
      issues: issues.length,
    };
    const run = db.prepare("INSERT INTO import_runs (ts, actor, summary) VALUES (?, ?, ?)").run(now, actor.name, JSON.stringify(summary));
    const runId = Number(run.lastInsertRowid);
    const ins = db.prepare("INSERT INTO import_issues (run_id, kind, detail, ref) VALUES (?, ?, ?, ?)");
    for (const i of issues) ins.run(runId, i.kind, i.detail, i.ref ?? null);
    audit(db, { actor, action: "import.run", targetType: "import", targetId: runId, newValue: summary, requestId });
    return { runId, summary };
  });
  const { runId, summary } = tx();
  log("info", "legacy import finished", { ...summary });
  return { runId, summary, issues };
}
