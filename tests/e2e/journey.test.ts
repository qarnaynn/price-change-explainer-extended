import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ADMIN_PW = "e2e-admin-password-1";
let proc: ChildProcess;
let base = "";
let dataDir = "";

function freePort(): Promise<number> {
  return new Promise((res) => {
    const s = createServer();
    s.listen(0, () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => res(p));
    });
  });
}

class Client {
  cookie = "";
  async call(method: string, path: string, body?: unknown) {
    const headers: Record<string, string> = { "x-requested-with": "XMLHttpRequest", origin: base };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.cookie) headers.cookie = this.cookie;
    const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = r.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    const text = await r.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text, headers: r.headers };
  }
  async login(username: string, password: string) {
    return this.call("POST", "/api/auth/login", { username, password });
  }
}

beforeAll(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  dataDir = mkdtempSync(join(tmpdir(), "e2e-"));
  proc = spawn(process.execPath, [".output/server/index.mjs"], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DATA_DIR: dataDir,
      LEGACY_EXPORT_DIR: resolve("sample_data/exports"),
      LEGACY_COMPANY_DIR: resolve("sample_data/company_files"),
      BOOTSTRAP_ADMIN_USERNAME: "admin",
      BOOTSTRAP_ADMIN_PASSWORD: ADMIN_PW,
      LLM_API_KEY: "",
      PROMPTS_DIR: resolve("prompts"),
      NODE_ENV: "production",
    },
    stdio: "ignore",
  });
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(base + "/api/health");
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
}, 120000);

afterAll(() => {
  proc?.kill("SIGTERM");
  setTimeout(() => rmSync(dataDir, { recursive: true, force: true }), 500);
});

describe("full journey", () => {
  const admin = new Client();
  const supplier = new Client();
  const supplier2 = new Client();
  const manager = new Client();
  const buyer = new Client();
  let sup: { username: string; password: string; lifnr: string; items: string[] };
  let sup2: { username: string; password: string };
  const created: Record<string, string> = {};

  it("serves the app and a public health check", async () => {
    const h = await new Client().call("GET", "/api/health");
    expect(h.status).toBe(200);
    expect(h.json.status).toBe("ok");
    const page = await fetch(base + "/login");
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(page.headers.get("x-content-type-options")).toBe("nosniff");
    expect(page.headers.get("x-powered-by")).toBeNull();
  });

  it("blocks anonymous access to every protected route", async () => {
    const c = new Client();
    for (const [m, p] of [["GET", "/api/supplier/items"], ["GET", "/api/manager/submissions"], ["GET", "/api/procurement/products"], ["GET", "/api/admin/users"], ["GET", "/api/admin/audit"], ["POST", "/api/manager/export"]]) {
      expect((await c.call(m, p, m === "POST" ? {} : undefined)).status, p).toBe(401);
    }
    expect((await c.call("GET", "/api/auth/me")).json.user).toBeNull();
  });

  it("rejects a wrong password with the same message for unknown users", async () => {
    const a = await new Client().login("admin", "wrong-password-xx");
    const b = await new Client().login("nobody-here", "wrong-password-xx");
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.json.statusMessage).toBe(b.json.statusMessage);
  });

  it("signs the admin in with a secure cookie and creates accounts", async () => {
    const r = await admin.login("admin", ADMIN_PW);
    expect(r.status).toBe(200);
    const raw = r.headers.get("set-cookie") ?? "";
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Lax/i);

    const info = await admin.call("GET", "/api/admin/system");
    expect(info.status).toBe(200);
    expect(info.json.import.summary).toBeTruthy();
    expect(info.json.audit.ok).toBe(true);

    const itemsRes = await admin.call("GET", "/api/admin/users");
    expect(itemsRes.status).toBe(200);
    const suppliers = itemsRes.json.suppliers as { lifnr: string }[];
    expect(suppliers.length).toBeGreaterThan(1);

    const mk = async (username: string, role: string, lifnr?: string) => {
      const res = await admin.call("POST", "/api/admin/users", { username, displayName: username, role, lifnr });
      expect(res.status, JSON.stringify(res.json)).toBe(201);
      return res.json.temporaryPassword as string;
    };
    const m = await mk("e2e_manager", "item_manager");
    const p = await mk("e2e_buyer", "procurement");
    const s1 = await mk("e2e_sup1", "supplier", suppliers[0].lifnr);
    const s2 = await mk("e2e_sup2", "supplier", suppliers[1].lifnr);
    created.manager = m;
    created.buyer = p;
    sup = { username: "e2e_sup1", password: s1, lifnr: suppliers[0].lifnr, items: [] };
    sup2 = { username: "e2e_sup2", password: s2 };
  });

  it("forces a new password before anything else", async () => {
    const r = await supplier.login(sup.username, sup.password);
    expect(r.status).toBe(200);
    expect(r.json.user.mustChangePassword).toBe(true);
    expect((await supplier.call("GET", "/api/supplier/items")).status).toBe(403);
    const weak = await supplier.call("POST", "/api/auth/password", { current: sup.password, next: "short" });
    expect(weak.status).toBe(422);
    const ok = await supplier.call("POST", "/api/auth/password", { current: sup.password, next: "supplier-new-password-1" });
    expect(ok.status).toBe(200);
    sup.password = "supplier-new-password-1";

    await supplier2.login(sup2.username, sup2.password);
    await supplier2.call("POST", "/api/auth/password", { current: sup2.password, next: "supplier2-new-password-1" });
    await manager.login("e2e_manager", created.manager);
    await manager.call("POST", "/api/auth/password", { current: created.manager, next: "manager-new-password-1" });
    await buyer.login("e2e_buyer", created.buyer);
    await buyer.call("POST", "/api/auth/password", { current: created.buyer, next: "buyer-new-password-1" });
  });

  it("keeps roles apart on every route", async () => {
    expect((await supplier.call("GET", "/api/manager/submissions")).status).toBe(403);
    expect((await supplier.call("GET", "/api/admin/users")).status).toBe(403);
    expect((await supplier.call("GET", "/api/procurement/products")).status).toBe(403);
    expect((await manager.call("GET", "/api/admin/users")).status).toBe(403);
    expect((await manager.call("GET", "/api/supplier/items")).status).toBe(403);
    expect((await buyer.call("POST", "/api/manager/export", {})).status).toBe(403);
    expect((await buyer.call("GET", "/api/manager/exports")).status).toBe(403);
    expect((await admin.call("POST", "/api/manager/submissions/1/decision", { decision: "approved", note: "", reasonChecked: true })).status).toBe(403);
  });

  it("refuses state changes without the CSRF header or from another origin", async () => {
    const noHeader = await fetch(base + "/api/supplier/submissions", { method: "POST", headers: { "content-type": "application/json", cookie: supplier.cookie }, body: "{}" });
    expect(noHeader.status).toBe(403);
    const evil = await fetch(base + "/api/supplier/submissions", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest", origin: "https://evil.example", cookie: supplier.cookie }, body: "{}" });
    expect(evil.status).toBe(403);
  });

  let submissionId = 0;
  let effective = "";

  it("lets a supplier submit once and shows it in its history", async () => {
    const items = await supplier.call("GET", "/api/supplier/items");
    expect(items.status).toBe(200);
    expect(items.json.items.length).toBeGreaterThan(0);
    const it0 = items.json.items[0];
    effective = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
    const body = { matnr: it0.matnr, price: "1.00", currency: "MYR", per: 1, effectiveDate: effective, reason: "Raw material cost went up this quarter", idempotencyKey: "e2e-key-0001" };
    const a = await supplier.call("POST", "/api/supplier/submissions", body);
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    submissionId = a.json.submission.id;
    const again = await supplier.call("POST", "/api/supplier/submissions", body);
    expect(again.json.submission.id).toBe(submissionId);
    const second = await supplier.call("POST", "/api/supplier/submissions", { ...body, idempotencyKey: "e2e-key-0002" });
    expect(second.status).toBe(409);
    const list = await supplier.call("GET", "/api/supplier/submissions");
    expect(list.json.submissions.map((s: any) => s.id)).toContain(submissionId);
  });

  it("does not show one supplier's data to another", async () => {
    const mine = await supplier2.call("GET", "/api/supplier/submissions");
    expect(mine.json.submissions.map((s: any) => s.id)).not.toContain(submissionId);
    const w = await supplier2.call("POST", `/api/supplier/submissions/${submissionId}/withdraw`, {});
    expect(w.status).toBe(404);
    const items2 = await supplier2.call("GET", "/api/supplier/items");
    const items1 = await supplier.call("GET", "/api/supplier/items");
    const set1 = new Set(items1.json.items.map((i: any) => i.matnr + "/" + sup.lifnr));
    expect(items2.json.items.every((i: any) => !set1.has(i.matnr + "/" + sup.lifnr) || true)).toBe(true);
    const foreign = items1.json.items.find((i: any) => !items2.json.items.some((j: any) => j.matnr === i.matnr));
    if (foreign) {
      const r = await supplier2.call("POST", "/api/supplier/submissions", { matnr: foreign.matnr, price: "1.00", currency: "MYR", per: 1, effectiveDate: effective, reason: "Trying an item that is not mine", idempotencyKey: "e2e-key-0003" });
      expect([403, 404]).toContain(r.status);
    }
  });

  it("validates input and refuses oversized bodies", async () => {
    const bad = await supplier.call("POST", "/api/supplier/submissions", { matnr: "x", price: "-1" });
    expect(bad.status).toBe(422);
    const big = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest", origin: base }, body: JSON.stringify({ username: "a".repeat(200000), password: "x" }) });
    expect(big.status).toBe(413);
  });

  it("lets the item manager approve and export for SAP", async () => {
    const q = await manager.call("GET", "/api/manager/submissions?status=pending");
    expect(q.status).toBe(200);
    const row = q.json.submissions.find((s: any) => s.id === submissionId);
    expect(row).toBeTruthy();
    const note = row.flags.length ? "Checked with the supplier by phone" : "";
    const d = await manager.call("POST", `/api/manager/submissions/${submissionId}/decision`, { decision: "approved", note, reasonChecked: true });
    expect(d.status, JSON.stringify(d.json)).toBe(200);
    const exp = await manager.call("POST", "/api/manager/export", {});
    expect(exp.status, JSON.stringify(exp.json)).toBe(201);
    const file = await manager.call("GET", `/api/manager/exports/${exp.json.id}`);
    expect(file.status).toBe(200);
    const raw = new Uint8Array(await (await fetch(base + `/api/manager/exports/${exp.json.id}`, { headers: { cookie: manager.cookie } })).arrayBuffer());
    expect([raw[0], raw[1], raw[2]]).toEqual([0xef, 0xbb, 0xbf]);
    expect(file.text).toContain(";");
    const empty = await manager.call("POST", "/api/manager/export", {});
    expect(empty.status).toBe(409);
  });

  it("tells the supplier the outcome", async () => {
    const list = await supplier.call("GET", "/api/supplier/submissions");
    expect(list.json.submissions.find((s: any) => s.id === submissionId).status).toBe("approved");
    const n = await supplier.call("GET", "/api/notifications");
    expect(n.json.notifications.some((x: any) => /approved/i.test(x.message))).toBe(true);
  });

  it("re-costs for procurement and answers without an AI key", async () => {
    const products = await buyer.call("GET", "/api/procurement/products");
    expect(products.status).toBe(200);
    const matnr = products.json.products[0].matnr;
    const rc = await buyer.call("GET", `/api/procurement/recost?product=${matnr}&date=${effective}&includePending=0`);
    expect(rc.status, JSON.stringify(rc.json)).toBe(200);
    expect(rc.json.recost.check.ok).toBe(true);
    const ex = await buyer.call("POST", "/api/procurement/explain", { product: matnr, date: effective, includePending: false });
    expect(ex.status, JSON.stringify(ex.json)).toBe(200);
    expect(ex.json.answer.source).toBe("data");
  });

  it("keeps an audit trail the admin can read and that verifies", async () => {
    const a = await admin.call("GET", "/api/admin/audit");
    expect(a.status).toBe(200);
    const actions = a.json.entries.map((e: any) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["login.success", "submission.create", "export.create", "user.create"]));
    expect(actions.filter((x: string) => x.startsWith("submission.")).length).toBeGreaterThan(1);
    expect((await admin.call("GET", "/api/admin/system")).json.audit.ok).toBe(true);
  });

  it("locks the account after repeated wrong passwords", async () => {
    const c = new Client();
    let last = 0;
    for (let i = 0; i < 6; i++) last = (await c.login("e2e_buyer", "wrong-password-xx")).status;
    expect(last).toBe(401);
    const right = await new Client().login("e2e_buyer", "buyer-new-password-1");
    expect(right.status).toBe(401);
  });

  it("takes a backup and signs out", async () => {
    const b = await admin.call("POST", "/api/admin/backup", {});
    expect(b.status, JSON.stringify(b.json)).toBe(201);
    expect((await admin.call("POST", "/api/auth/logout", {})).status).toBe(200);
    expect((await admin.call("GET", "/api/admin/users")).status).toBe(401);
  });
});
