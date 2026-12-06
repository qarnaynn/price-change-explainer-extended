import type { Db } from "../db";
import { audit } from "../utils/audit";
import type { SessionUser } from "../utils/auth";
import { actorOf } from "../utils/auth";
import { nowIso } from "../utils/dates";
import { fail } from "../utils/errors";
import type { SubmissionRow } from "./submissions";

const HEADER = ["Material", "Vendor", "Valid from", "Net price", "Crcy", "Per", "Supplier", "Reason", "Submission", "Approved by", "Approved on", "SAP status"];

function safe(text: string): string {
  const t = text.replace(/[;\r\n\t]+/g, " ").trim();
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function sapDate(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
}

function sapPrice(price: string): string {
  const [i, f = ""] = price.split(".");
  const frac = f.replace(/0+$/, "").padEnd(2, "0");
  return `${i},${frac}`;
}

export function buildCsv(db: Db, rows: SubmissionRow[]): string {
  const out = [HEADER.join(";")];
  for (const r of rows) {
    const sup = db.prepare("SELECT name, in_sap FROM suppliers WHERE lifnr = ?").get(r.lifnr) as { name: string; in_sap: number };
    const item = db.prepare("SELECT in_sap FROM items WHERE matnr = ?").get(r.matnr) as { in_sap: number };
    const link = db.prepare("SELECT in_sap FROM item_suppliers WHERE matnr = ? AND lifnr = ?").get(r.matnr, r.lifnr) as { in_sap: number } | undefined;
    const by = r.decided_by ? (db.prepare("SELECT display_name FROM users WHERE id = ?").get(r.decided_by) as { display_name: string }).display_name : "";
    let status = "READY";
    if (!sup.in_sap) status = "CREATE VENDOR IN SAP FIRST";
    else if (!item.in_sap) status = "CREATE MATERIAL IN SAP FIRST";
    else if (!link?.in_sap) status = "CREATE INFO RECORD IN SAP FIRST";
    out.push(
      [
        r.matnr.padStart(18, "0"),
        r.lifnr.padStart(10, "0"),
        sapDate(r.effective_date),
        sapPrice(r.price),
        r.currency,
        String(r.per),
        safe(sup.name),
        safe(r.reason),
        String(r.id),
        safe(by),
        r.decided_at ? sapDate(r.decided_at.slice(0, 10)) : "",
        status,
      ].join(";"),
    );
  }
  return "﻿" + out.join("\r\n") + "\r\n";
}

export function createExport(db: Db, user: SessionUser, requestId: string | null): { id: number; filename: string; rowCount: number } {
  if (user.role !== "item_manager") fail(403, "Only the item manager can export.");
  const tx = db.transaction(() => {
    const rows = db.prepare("SELECT * FROM submissions WHERE status = 'approved' AND exported_at IS NULL ORDER BY id").all() as SubmissionRow[];
    if (!rows.length) fail(409, "Nothing new to export. Every approved price is already in an export file.");
    const now = nowIso();
    const filename = `SAP_PRICE_UPDATE_${now.slice(0, 10).replace(/-/g, "")}_${now.slice(11, 19).replace(/:/g, "")}.csv`;
    const info = db.prepare("INSERT INTO exports (created_at, created_by, filename, row_count, content) VALUES (?, ?, ?, ?, ?)").run(now, user.id, filename, rows.length, buildCsv(db, rows));
    const id = Number(info.lastInsertRowid);
    db.prepare(`UPDATE submissions SET exported_at = ?, export_id = ? WHERE id IN (${rows.map(() => "?").join(",")})`).run(now, id, ...rows.map((r) => r.id));
    audit(db, { actor: actorOf(user), action: "export.create", targetType: "export", targetId: id, newValue: { filename, rows: rows.length, submissions: rows.map((r) => r.id) }, requestId });
    return { id, filename, rowCount: rows.length };
  });
  return tx();
}

export function listExports(db: Db) {
  return (db.prepare("SELECT e.id, e.created_at, e.filename, e.row_count, u.display_name AS created_by FROM exports e LEFT JOIN users u ON u.id = e.created_by ORDER BY e.id DESC LIMIT 50").all() as {
    id: number;
    created_at: string;
    filename: string;
    row_count: number;
    created_by: string | null;
  }[]).map((r) => ({ id: r.id, createdAt: r.created_at, filename: r.filename, rowCount: r.row_count, createdBy: r.created_by }));
}

export function readExport(db: Db, id: number): { filename: string; content: string } {
  const row = db.prepare("SELECT filename, content FROM exports WHERE id = ?").get(id) as { filename: string; content: string } | undefined;
  if (!row) fail(404, "Export not found.");
  return row;
}
