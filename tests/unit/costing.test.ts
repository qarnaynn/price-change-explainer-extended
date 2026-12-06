import { describe, expect, it } from "vitest";
import { dec } from "../../server/utils/money";
import { lineValue, unitCost } from "../../server/services/costing";
import { recostProduct } from "../../server/services/recost";
import { freshDb } from "../helpers";

describe("re-costing reproduces SAP", () => {
  it("matches every line of every sample product before any submission is applied", async () => {
    const db = await freshDb();
    for (const p of ["200001", "200004", "200008"]) {
      const rc = recostProduct(db, p, "2026-12-01");
      expect(rc.check.mismatches).toEqual([]);
      expect(rc.check.ok).toBe(true);
      expect(rc.totals.recosted).toBe(rc.totals.sap);
    }
  });

  it("averages supplier prices per unit and rounds like SAP", () => {
    const u = unitCost([
      { price: "0.6513", per: 1, rate: "1" },
      { price: "0.1117", per: 1, rate: "4.95" },
    ]);
    expect(u.toFixed(5)).toBe("0.60211");
    expect(unitCost([{ price: "50.28", per: 100, rate: "1" }]).toFixed(5)).toBe("0.50280");
    expect(unitCost([]).toFixed(5)).toBe("0.00000");
  });

  it("rounds a line value the same way SAP does on a half-cent tie", () => {
    expect(lineValue(dec("1"), dec("0.93595")).toFixed(4)).toBe("0.9359");
    expect(lineValue(dec("12"), dec("0.01888")).toFixed(4)).toBe("0.2266");
  });

  it("applies an approved submission only from its effective date", async () => {
    const db = await freshDb();
    const base = recostProduct(db, "200001", "2027-06-01").totals.recosted;
    db.prepare("INSERT OR IGNORE INTO users (id, username, display_name, role, password_hash, created_at) VALUES (900,'t','t','item_manager','x','2026-01-01')").run();
    db.prepare("INSERT INTO submissions (matnr, lifnr, price, currency, per, effective_date, reason, status, created_at) VALUES ('100005','0000100009','9.00','MYR',1,'2027-03-01','Big increase for testing','approved','2026-12-01T00:00:00Z')").run();
    expect(recostProduct(db, "200001", "2027-02-01").totals.recosted).toBe(base);
    expect(recostProduct(db, "200001", "2027-04-01").totals.recosted).not.toBe(base);
  });

  it("ignores pending submissions unless asked", async () => {
    const db = await freshDb();
    db.prepare("INSERT INTO submissions (matnr, lifnr, price, currency, per, effective_date, reason, status, created_at) VALUES ('100005','0000100009','9.00','MYR',1,'2027-03-01','Pending increase for testing','pending','2026-12-01T00:00:00Z')").run();
    const without = recostProduct(db, "200001", "2027-04-01").totals.recosted;
    const withIt = recostProduct(db, "200001", "2027-04-01", { includePending: true }).totals.recosted;
    expect(without).not.toBe(withIt);
  });

  it("refuses to apply submissions when the SAP check fails", async () => {
    const db = await freshDb();
    db.prepare("UPDATE sap_conditions SET price = '999' WHERE matnr = '100005'").run();
    db.prepare("INSERT INTO submissions (matnr, lifnr, price, currency, per, effective_date, reason, status, created_at) VALUES ('100005','0000100009','9.00','MYR',1,'2027-03-01','Approved increase for testing','approved','2026-12-01T00:00:00Z')").run();
    const rc = recostProduct(db, "200001", "2027-04-01");
    expect(rc.check.ok).toBe(false);
    expect(rc.lines.every((l) => !l.usesSubmission)).toBe(true);
  });
});
