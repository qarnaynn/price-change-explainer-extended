import { readFileSync } from "node:fs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const file = process.env.ACCOUNTS_FILE ?? "data/demo_accounts.txt";
const users = Number(process.env.USERS ?? 20);
const seconds = Number(process.env.SECONDS ?? 30);

const accounts = readFileSync(file, "utf8")
  .split("\n")
  .map((l) => l.match(/^(\S+)\s+(\S+)\s+\((\w+)/))
  .filter(Boolean)
  .map((m) => ({ username: m[1], password: m[2], role: m[3] }));

if (!accounts.length) {
  console.error("no accounts found in " + file);
  process.exit(1);
}

const times = [];
let errors = 0;

async function call(cookie, method, path, body) {
  const headers = { "x-requested-with": "XMLHttpRequest", origin: base };
  if (cookie) headers.cookie = cookie;
  if (body) headers["content-type"] = "application/json";
  const t = performance.now();
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  await r.arrayBuffer();
  const ms = performance.now() - t;
  return { r, ms };
}

async function session(acc) {
  const { r } = await call("", "POST", "/api/auth/login", { username: acc.username, password: acc.password });
  if (!r.ok) throw new Error(`login failed for ${acc.username}: ${r.status}`);
  return r.headers.get("set-cookie").split(";")[0];
}

const plan = {
  supplier: [["GET", "/api/supplier/items"], ["GET", "/api/supplier/submissions"], ["GET", "/api/notifications"]],
  item_manager: [["GET", "/api/manager/submissions?status=pending"], ["GET", "/api/manager/exports"], ["GET", "/api/notifications"]],
  procurement: [["GET", "/api/procurement/products"], ["GET", "/api/procurement/recost?product=200001&date=2027-06-01&includePending=1"], ["GET", "/api/procurement/recost?product=200004&date=2027-06-01&includePending=0"]],
};

async function worker(acc, until) {
  const cookie = await session(acc);
  const steps = plan[acc.role];
  let i = 0;
  while (performance.now() < until) {
    const [m, p] = steps[i++ % steps.length];
    const { r, ms } = await call(cookie, m, p);
    times.push(ms);
    if (!r.ok) errors++;
    await new Promise((res) => setTimeout(res, 150 + Math.random() * 350));
  }
}

const supplierPool = accounts.filter((a) => a.role === "supplier");
const others = accounts.filter((a) => a.role !== "supplier");
const picks = [];
for (let i = 0; i < users; i++) picks.push(i % 5 === 0 && others.length ? others[(i / 5) % others.length | 0] : supplierPool[i % supplierPool.length]);

const until = performance.now() + seconds * 1000;
const started = Date.now();
await Promise.all(picks.map((a) => worker(a, until)));

times.sort((a, b) => a - b);
const q = (p) => times[Math.min(times.length - 1, Math.floor(times.length * p))];
const result = {
  date: new Date(started).toISOString(),
  users,
  seconds,
  requests: times.length,
  errors,
  p50_ms: Math.round(q(0.5)),
  p95_ms: Math.round(q(0.95)),
  p99_ms: Math.round(q(0.99)),
  max_ms: Math.round(times[times.length - 1]),
  requestsPerSecond: Number((times.length / seconds).toFixed(1)),
  target: "p95 under 1000 ms",
  passed: q(0.95) < 1000 && errors === 0,
};
console.log(JSON.stringify(result, null, 2));
process.exit(result.passed ? 0 : 1);
