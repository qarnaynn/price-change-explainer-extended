import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import readExcel from "read-excel-file/node";
import { Decimal, dec } from "../utils/money";
import { BadFile } from "./parse";

export type OldBomLine = { matnr: string; qty: Decimal; unitCost: Decimal; value: Decimal };
export type OldBom = { product: string; costingDate: string | null; materialTotal: Decimal; lines: OldBomLine[]; source: string };

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

function cellNum(v: unknown): Decimal | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? dec(String(v)) : null;
  const s = String(v).trim().replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? dec(s) : null;
}

export async function loadOldBom(path: string, name: string): Promise<OldBom> {
  if (!name.toLowerCase().endsWith(".xlsx")) throw new BadFile(`skipped ${name}: not an .xlsx file`);
  if (statSync(path).size > 20 * 1024 * 1024) throw new BadFile(`skipped ${name}: too big`);
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readExcel(path)) as { sheet: string; data: unknown[][] }[];
  } catch {
    throw new BadFile(`cannot open ${name}`);
  }
  const wanted = ["Item", "Part No", "Part Description", "Qty", "UoM", "Supplier"];
  let rows: unknown[][] | null = null;
  let headerAt = -1;
  for (const s of sheets) {
    for (let i = 0; i < Math.min(s.data.length, 20); i++) {
      const cells = s.data[i].map(cellText);
      if (wanted.every((w, k) => cells[k] === w)) {
        rows = s.data;
        headerAt = i;
        break;
      }
    }
    if (rows) break;
  }
  if (!rows) throw new BadFile(`${name}: no costing sheet found`);
  const header = rows[headerAt].map(cellText);
  const col = (h: string) => header.indexOf(h);
  const cQty = col("Qty");
  const cUnit = col("Unit Cost (avg)");
  const cExt = col("Ext. Cost");
  let product: string | null = null;
  let costingDate: string | null = null;
  for (let i = 0; i < headerAt; i++) {
    const r = rows[i].map(cellText);
    if (r[0].toLowerCase() === "product") product = r[2].replace(/^0+/, "");
    r.forEach((c, k) => {
      if (c.toLowerCase().startsWith("costing date") && /^\d{4}-\d{2}-\d{2}$/.test(r[k + 1] ?? "")) costingDate = r[k + 1];
    });
  }
  if (!product) {
    const m = /_(2\d{5})_/.exec(name);
    product = m ? m[1] : null;
  }
  if (!product) throw new BadFile(`${name}: product code not found`);
  const lines: OldBomLine[] = [];
  let total: Decimal | null = null;
  for (let i = headerAt + 1; i < rows.length; i++) {
    const r = rows[i];
    const first = cellText(r[0]);
    if (first.toUpperCase().startsWith("TOTAL MATERIAL COST")) {
      total = cellNum(r[cExt]);
      continue;
    }
    const part = cellText(r[1]);
    if (/^\d{4}$/.test(first) && part) {
      const qty = cellNum(r[cQty]);
      const unit = cellNum(r[cUnit]);
      const value = cellNum(r[cExt]);
      if (qty && unit && value) lines.push({ matnr: part.replace(/^0+/, ""), qty, unitCost: unit, value });
    }
  }
  if (!total) throw new BadFile(`${name}: TOTAL MATERIAL COST row not found`);
  return { product, costingDate, materialTotal: total, lines, source: name };
}

export async function loadAllOldBoms(folder: string): Promise<{ boms: Map<string, OldBom>; notes: string[] }> {
  const boms = new Map<string, OldBom>();
  const notes: string[] = [];
  for (const name of readdirSync(folder).sort()) {
    const p = join(folder, name);
    if (statSync(p).isDirectory() || name.startsWith("~$")) continue;
    try {
      const b = await loadOldBom(p, name);
      if (boms.has(b.product)) notes.push(`two old BOM files for product ${b.product}: ${boms.get(b.product)!.source} and ${name}; kept the first`);
      else boms.set(b.product, b);
    } catch (e) {
      notes.push(e instanceof BadFile ? e.message : `${name}: could not be read`);
    }
  }
  return { boms, notes };
}
