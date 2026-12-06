import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import readExcel from "read-excel-file/node";
import { Decimal, dec } from "../utils/money";
import { BadFile } from "./parse";

const LAYOUTS: Record<string, Record<string, string>> = {
  history: { date: "Date", supplier: "Supplier", currency: "Cur", price: "Price", remark: "Why" },
  ledger: { date: "Eff. Date", supplier: "Supplier Name", origin: "Origin", currency: "CCY", per: "UOM Qty", price: "Unit Price", change: "chg %", remark: "Supplier remarks", received: "Recv" },
  grouped: { supplier: "Supplier", origin: "Local/OS", date: "Effective", currency: "Cur", per: "Per", old_price: "Old Price", price: "New Price", change: "%", remark: "Reason (supplier)", received: "Date rec'd" },
  numbered: { no: "No.", date: "Date", supplier: "Vendor", currency: "Curr", old_price: "Before", price: "After", change: "Chg", remark: "Remarks" },
};

export type PriceRow = { part: string; supplierRaw: string; date: string | null; currency: string | null; price: Decimal | null; remark: string; file: string; sheet: string; row: number };

function text(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

export function parseDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2}|\d{4})$/.exec(s);
  if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = /^(\d{1,2})-([A-Za-z]{3})[a-z]*-(\d{2}|\d{4})$/.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}`;
  return null;
}

export function parseDecimal(v: unknown): { value: Decimal | null; currency: string | null } {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return { value: null, currency: null };
  if (typeof v === "number") return { value: Number.isFinite(v) ? dec(String(v)) : null, currency: null };
  const m = /^([A-Za-z]{3})?\s*([-0-9.,]+)\s*([A-Za-z]{3})?$/.exec(String(v).trim());
  if (!m) return { value: null, currency: null };
  let num = m[2];
  num = num.includes(",") && !num.includes(".") ? num.replace(",", ".") : num.replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(num)) return { value: null, currency: null };
  return { value: dec(num), currency: ((m[1] || m[3] || "").toUpperCase() || null) };
}

function findHeader(rows: unknown[][]): { at: number; layout: string; cols: Record<string, number> } | null {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = rows[i].map(text);
    for (const [layout, spec] of Object.entries(LAYOUTS)) {
      const labels = Object.values(spec);
      if (labels.every((l) => cells.includes(l))) {
        const cols: Record<string, number> = {};
        for (const [k, l] of Object.entries(spec)) cols[k] = cells.indexOf(l);
        return { at: i, layout, cols };
      }
    }
  }
  return null;
}

export async function loadPriceList(path: string, name: string): Promise<PriceRow[]> {
  if (!name.toLowerCase().endsWith(".xlsx")) throw new BadFile(`not an .xlsx file: ${name}`);
  if (statSync(path).size > 20 * 1024 * 1024) throw new BadFile(`file too big: ${name}`);
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readExcel(path)) as { sheet: string; data: unknown[][] }[];
  } catch {
    throw new BadFile(`cannot open ${name}`);
  }
  const fromName = /PriceList_(\d{6})/.exec(name)?.[1] ?? null;
  const out: PriceRow[] = [];
  for (const s of sheets) {
    const h = findHeader(s.data);
    if (!h) continue;
    let part = fromName;
    for (let i = 0; i < Math.min(4, s.data.length) && !part; i++) {
      for (const c of s.data[i].slice(0, 6)) {
        const hit = /\b(1\d{5})\b/.exec(text(c));
        if (hit) {
          part = hit[1];
          break;
        }
      }
    }
    if (!part) continue;
    let lastSupplier = "";
    for (let i = h.at + 1; i < s.data.length; i++) {
      const r = s.data[i];
      if (r.every((v) => v === null || v === undefined)) continue;
      const first = text(r[0]);
      if (first.startsWith("---") || first.toLowerCase().startsWith("total")) continue;
      let supplier = text(r[h.cols.supplier]);
      if (h.layout === "grouped") {
        if (supplier) lastSupplier = supplier;
        else supplier = lastSupplier;
      }
      if (!supplier) continue;
      const price = parseDecimal(r[h.cols.price]);
      const currency = text(r[h.cols.currency]).toUpperCase() || price.currency;
      out.push({ part, supplierRaw: supplier, date: parseDate(r[h.cols.date]), currency: currency || null, price: price.value, remark: h.cols.remark !== undefined ? text(r[h.cols.remark]) : "", file: name, sheet: s.sheet, row: i + 1 });
    }
  }
  return out;
}

export async function loadAllPriceLists(folder: string): Promise<{ rows: PriceRow[]; notes: string[] }> {
  const rows: PriceRow[] = [];
  const notes: string[] = [];
  for (const name of readdirSync(folder).sort()) {
    const p = join(folder, name);
    if (name.startsWith("~$") || statSync(p).isDirectory()) continue;
    try {
      rows.push(...(await loadPriceList(p, name)));
    } catch (e) {
      notes.push(e instanceof BadFile ? e.message : `${name}: could not be read`);
    }
  }
  return { rows, notes };
}
