import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../server/db";
import { verifyAudit } from "../../server/utils/audit";
import { createExport, readExport } from "../../server/services/export";
import { createSubmission, decideSubmission, withdrawSubmission } from "../../server/services/submissions";
import { addUser, freshDb, futureDate, input, supplierWithItems } from "../helpers";

let db: Db;
let sup: ReturnType<typeof addUser>;
let other: ReturnType<typeof addUser>;
let mgr: ReturnType<typeof addUser>;
let items: string[];

beforeEach(async () => {
  db = await freshDb();
  const s = supplierWithItems(db, 2);
  items = s.items;
  sup = addUser(db, "sup1", "supplier", s.lifnr);
  const o = db.prepare("SELECT lifnr FROM item_suppliers WHERE lifnr <> ? LIMIT 1").get(s.lifnr) as { lifnr: string };
  other = addUser(db, "sup2", "supplier", o.lifnr);
  mgr = addUser(db, "mgr", "item_manager");
});

describe("submission rules", () => {
  it("accepts a normal submission and keeps it pending", () => {
    const { submission } = createSubmission(db, sup, input({ matnr: items[0], price: "1.50" }), null);
    expect(submission.status).toBe("pending");
    expect(submission.price).toBe("1.50");
  });

  it("only lets a supplier submit for its own items", () => {
    const foreign = (db.prepare("SELECT matnr FROM item_suppliers WHERE lifnr = ? AND matnr NOT IN (SELECT matnr FROM item_suppliers WHERE lifnr = ?) LIMIT 1").get(other.lifnr, sup.lifnr) as { matnr: string }).matnr;
    expect(() => createSubmission(db, sup, input({ matnr: foreign }), null)).toThrow(/not on your supplier list/);
  });

  it("returns the same submission for a repeated form key", () => {
    const i = input({ matnr: items[0] });
    const a = createSubmission(db, sup, i, null);
    const b = createSubmission(db, sup, i, null);
    expect(b.duplicate).toBe(true);
    expect(b.submission.id).toBe(a.submission.id);
  });

  it("blocks a second pending submission for the same item", () => {
    createSubmission(db, sup, input({ matnr: items[0] }), null);
    expect(() => createSubmission(db, sup, input({ matnr: items[0], price: "2.00" }), null)).toThrow(/already have submission/);
  });

  it("rejects dates in the past and unknown currencies", () => {
    expect(() => createSubmission(db, sup, input({ matnr: items[0], effectiveDate: "2020-01-01" }), null)).toThrow(/past/);
    expect(() => createSubmission(db, sup, input({ matnr: items[0], currency: "XYZ" }), null)).toThrow(/exchange rate/);
  });

  it("flags a change above the limit", () => {
    const { submission } = createSubmission(db, sup, input({ matnr: items[0], price: "500.00" }), null);
    expect(JSON.parse(submission.flags)).toContain("large_change");
  });

  it("flags a supplier that SAP does not know", () => {
    db.prepare("INSERT INTO suppliers (lifnr, name, in_sap, created_at) VALUES ('NEW-0001','Newco',0,'2026-01-01')").run();
    db.prepare("INSERT INTO item_suppliers (matnr, lifnr, in_sap) VALUES (?, 'NEW-0001', 0)").run(items[0]);
    const n = addUser(db, "newco", "supplier", "NEW-0001");
    const { submission } = createSubmission(db, n, input({ matnr: items[0], price: "1.00" }), null);
    expect(JSON.parse(submission.flags)).toContain("not_in_sap");
  });

  it("cannot edit or delete a submission directly", () => {
    const { submission } = createSubmission(db, sup, input({ matnr: items[0] }), null);
    expect(() => db.prepare("UPDATE submissions SET price = '0.01' WHERE id = ?").run(submission.id)).toThrow(/cannot be edited/);
    expect(() => db.prepare("DELETE FROM submissions WHERE id = ?").run(submission.id)).toThrow(/cannot be deleted/);
  });

  it("lets only the owner withdraw, and only while pending", () => {
    const { submission } = createSubmission(db, sup, input({ matnr: items[0] }), null);
    expect(() => withdrawSubmission(db, other, submission.id, null)).toThrow(/not found/);
    expect(withdrawSubmission(db, sup, submission.id, null).status).toBe("withdrawn");
    expect(() => withdrawSubmission(db, sup, submission.id, null)).toThrow(/already/);
  });
});

describe("approval flow", () => {
  it("approves, records the price change and tells the supplier", () => {
    const { submission } = createSubmission(db, sup, input({ matnr: items[0], price: "1.00" }), null);
    const done = decideSubmission(db, mgr, submission.id, "approved", "Checked with the supplier by phone", null);
    expect(done.status).toBe("approved");
    const log = db.prepare("SELECT action FROM audit_log WHERE target_id IN (?, ?) ORDER BY id").all(String(submission.id), `${items[0]}/${sup.lifnr}`) as { action: string }[];
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["submission.create", "submission.approve", "price.change"]));
    const note = db.prepare("SELECT message FROM notifications WHERE user_id = ? ORDER BY id DESC").get(sup.id) as { message: string };
    expect(note.message).toMatch(/approved/);
  });

  it("needs a note to reject and to approve a flagged submission", () => {
    const flagged = createSubmission(db, sup, input({ matnr: items[0], price: "500.00" }), null).submission;
    expect(() => decideSubmission(db, mgr, flagged.id, "approved", "", null)).toThrow(/flagged/);
    expect(decideSubmission(db, mgr, flagged.id, "approved", "Checked the quote with the supplier", null).status).toBe("approved");
  });

  it("will not decide twice", () => {
    const { submission } = createSubmission(db, sup, input({ matnr: items[0] }), null);
    decideSubmission(db, mgr, submission.id, "rejected", "Does not match contract", null);
    expect(() => decideSubmission(db, mgr, submission.id, "approved", "", null)).toThrow(/already rejected/);
  });

  it("does not let suppliers or admins decide", () => {
    const { submission } = createSubmission(db, sup, input({ matnr: items[0] }), null);
    const admin = addUser(db, "adm", "admin");
    expect(() => decideSubmission(db, sup, submission.id, "approved", "", null)).toThrow(/Only the item manager/);
    expect(() => decideSubmission(db, admin, submission.id, "approved", "", null)).toThrow(/Only the item manager/);
  });
});

describe("SAP export", () => {
  it("exports each approved price once and keeps the file", () => {
    const a = createSubmission(db, sup, input({ matnr: items[0], price: "1.25" }), null).submission;
    createSubmission(db, sup, input({ matnr: items[1], price: "2.5" }), null);
    decideSubmission(db, mgr, a.id, "approved", "Checked with the supplier by phone", null);
    const made = createExport(db, mgr, null);
    expect(made.rowCount).toBe(1);
    const csv = readExport(db, made.id).content;
    const [y, m, d] = futureDate().split("-");
    expect(csv).toContain(`${d}.${m}.${y};1,25;MYR;1`);
    expect(csv).toContain(items[0].padStart(18, "0"));
    expect(() => createExport(db, mgr, null)).toThrow(/Nothing new/);
  });

  it("neutralises spreadsheet formulas in the reason", () => {
    const a = createSubmission(db, sup, input({ matnr: items[0], reason: "=HYPERLINK(1) cost went up a lot" }), null).submission;
    decideSubmission(db, mgr, a.id, "approved", "Checked with the supplier by phone", null);
    const csv = readExport(db, createExport(db, mgr, null).id).content;
    expect(csv).toContain(";'=HYPERLINK");
  });
});

describe("audit trail", () => {
  it("cannot be edited or deleted and the chain verifies", () => {
    createSubmission(db, sup, input({ matnr: items[0] }), null);
    expect(verifyAudit(db).ok).toBe(true);
    expect(() => db.prepare("UPDATE audit_log SET actor_name = 'x'").run()).toThrow(/append-only/);
    expect(() => db.prepare("DELETE FROM audit_log").run()).toThrow(/append-only/);
  });
});
