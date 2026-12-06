import { appendFileSync, mkdirSync, readFileSync } from "node:fs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const file = process.env.ACCOUNTS_FILE ?? "data/demo_accounts.txt";
const label = process.env.LABEL ?? "run";
const dates = (process.env.DATES ?? "2027-03-01,2027-06-01").split(",");
const products = (process.env.PRODUCTS ?? "200001,200004,200008").split(",");

const line = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith("demo.procurement"));
const [username, password] = line.split(/\s+/);

const headers = { "x-requested-with": "XMLHttpRequest", origin: base, "content-type": "application/json" };
const login = await fetch(base + "/api/auth/login", { method: "POST", headers, body: JSON.stringify({ username, password }) });
if (!login.ok) throw new Error("login failed " + login.status);
const cookie = login.headers.get("set-cookie").split(";")[0];

mkdirSync("logs", { recursive: true });
const rows = [];
for (const product of products) {
  for (const date of dates) {
    const t = performance.now();
    const r = await fetch(base + "/api/procurement/explain", { method: "POST", headers: { ...headers, cookie }, body: JSON.stringify({ product, date, includePending: true }) });
    const ms = Math.round(performance.now() - t);
    const j = await r.json();
    const a = j.answer;
    const row = {
      label,
      product,
      date,
      status: r.status,
      source: a?.source ?? "error",
      items: a?.items?.length ?? 0,
      cited: a?.items?.filter((i) => i.evidence?.length).length ?? 0,
      fallbackReason: a?.fallbackReason ?? null,
      latencyMs: ms,
    };
    rows.push(row);
    appendFileSync("logs/eval_runs.jsonl", JSON.stringify(row) + "\n");
    console.log(JSON.stringify(row));
  }
}
const ai = rows.filter((r) => r.source === "ai").length;
console.log(`${label}: ${ai}/${rows.length} answers came from the AI, the rest fell back to data only.`);
