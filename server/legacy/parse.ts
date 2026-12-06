import { readFileSync, statSync } from "node:fs";
import { Decimal, dec } from "../utils/money";

const MAX_FILE_BYTES = 20 * 1024 * 1024;

export class BadFile extends Error {}

export function readText(path: string): string {
  let size: number;
  try {
    size = statSync(path).size;
  } catch {
    throw new BadFile(`missing file: ${path.split(/[\\/]/).pop()}`);
  }
  if (size > MAX_FILE_BYTES) throw new BadFile(`file too big: ${path.split(/[\\/]/).pop()}`);
  const raw = readFileSync(path);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(raw);
  } catch {
    return new TextDecoder("windows-1252").decode(raw);
  }
}

export function sapNumber(text: string): Decimal | null {
  let s = String(text ?? "").trim();
  if (!s) return null;
  const neg = s.endsWith("-");
  s = s.replace(/-+$/, "").replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = dec(s);
  return neg ? n.neg() : n;
}

export function sapDate(text: string): string | null {
  const s = String(text ?? "").trim();
  if (!s) return null;
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function matnr(text: string): string {
  const s = String(text ?? "").trim().replace(/^0+/, "");
  return s || "0";
}

export function lifnr(text: string): string {
  return String(text ?? "").trim();
}

export type Row = { n: number; cells: string[] };

export function dataRows(path: string): Row[] {
  const out: Row[] = [];
  readText(path)
    .split(/\r?\n/)
    .forEach((line, i) => {
      const cells = line.split(";").map((c) => c.trim());
      if (cells.length > 0 && /^\d+$/.test(cells[0])) out.push({ n: i + 1, cells });
    });
  return out;
}

export type BomRow = { product: string; productName: string; itemNo: string; part: string; partName: string; qty: Decimal; uom: string; n: number };
export type CostedRow = BomRow & { unitCost: Decimal; value: Decimal };
export type ConditionRow = { lifnr: string; vendorName: string; part: string; price: Decimal; currency: string; per: number; valid_from: string; valid_to: string; n: number };

export function loadBom(path: string): BomRow[] {
  return dataRows(path).map(({ n, cells: c }) => ({
    product: matnr(c[0]),
    productName: c[1],
    itemNo: c[2],
    part: matnr(c[3]),
    partName: c[4],
    qty: sapNumber(c[5]) ?? dec(0),
    uom: c[6],
    n,
  }));
}

export function loadCosted(path: string): CostedRow[] {
  return dataRows(path).map(({ n, cells: c }) => ({
    product: matnr(c[0]),
    productName: c[1],
    itemNo: c[2],
    part: matnr(c[3]),
    partName: c[4],
    qty: sapNumber(c[5]) ?? dec(0),
    uom: c[6],
    unitCost: sapNumber(c[7]) ?? dec(0),
    value: sapNumber(c[8]) ?? dec(0),
    n,
  }));
}

export function loadCostedTotals(path: string): { totals: Map<string, Decimal>; costingDate: string | null } {
  const totals = new Map<string, Decimal>();
  let costingDate: string | null = null;
  for (const line of readText(path).split(/\r?\n/)) {
    const cells = line.split(";").map((c) => c.trim());
    const m = /Costing date:\s*(\d{2}\.\d{2}\.\d{4})/.exec(line);
    if (m && !costingDate) costingDate = sapDate(m[1]);
    if (cells[0] === "*" && cells.length > 8 && cells[4]?.startsWith("Material cost")) {
      const prod = matnr(cells[4].split(/\s+/).pop()!.replace(/:$/, ""));
      const total = sapNumber(cells[8]);
      if (total) totals.set(prod, total);
    }
  }
  return { totals, costingDate };
}

export function loadConditions(path: string): ConditionRow[] {
  const out: ConditionRow[] = [];
  for (const { n, cells: c } of dataRows(path)) {
    const price = sapNumber(c[4]);
    const from = sapDate(c[8]);
    const to = sapDate(c[9]);
    if (!price || !from || !to) continue;
    out.push({ lifnr: lifnr(c[0]), vendorName: c[1], part: matnr(c[2]), price, currency: c[5], per: Number(sapNumber(c[6]) ?? 1), valid_from: from, valid_to: to, n });
  }
  return out;
}

export function loadSe16(path: string): Record<string, string>[] {
  let header: string[] | null = null;
  const rows: Record<string, string>[] = [];
  for (const line of readText(path).split(/\r?\n/)) {
    const cells = line.split("\t");
    if (!header) {
      if (cells.length > 2) header = cells.map((h) => h.trim());
      continue;
    }
    if (cells.length === header.length) {
      const r: Record<string, string> = {};
      header.forEach((h, i) => (r[h] = cells[i].trim()));
      rows.push(r);
    }
  }
  return rows;
}

export function loadVendors(path: string) {
  return loadSe16(path).map((r) => ({ lifnr: r.LIFNR, name: r.NAME1, country: r.LAND1, currency: r.WAERS }));
}

export function loadMaterials(path: string) {
  return loadSe16(path).map((r) => ({ matnr: matnr(r.MATNR), name: r.MAKTX, uom: r.MEINS }));
}

export function loadRates(path: string) {
  const out: { currency: string; validFrom: string; rate: Decimal }[] = [];
  for (const r of loadSe16(path)) {
    const n = 99999999 - Number(r.GDATU);
    const s = String(n).padStart(8, "0");
    out.push({ currency: r.FCURR, validFrom: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`, rate: dec(r.UKURS) });
  }
  return out;
}
