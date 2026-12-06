import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import type { Db } from "../db";
import { audit } from "../utils/audit";
import type { SessionUser } from "../utils/auth";
import { actorOf } from "../utils/auth";
import { config } from "../utils/config";
import { nowIso, todayIn } from "../utils/dates";
import { fail } from "../utils/errors";
import { log } from "../utils/log";
import { dec, fixed } from "../utils/money";
import type { Recost, RecostLine, SubmissionNote } from "./recost";

export const PROMPT_VERSION = "explain-v1";

const SUSPICIOUS = /ignore|disregard|instruction|system prompt|assistant|you are|forget|override|respond with|answer with|<\s*\/?\s*\w+\s*>/i;

export type Base = "sap" | "old";

type PayloadSubmission = { id: string; supplier: string; submitted: string; effective: string; price: string; status: string; reason: string; flagged: boolean };
type PayloadItem = { matnr: string; name: string; qty: string; from_unit: string; to_unit: string; change_value: string; share_pct: string | null; direction: "up" | "down"; submissions: PayloadSubmission[] };
export type Payload = {
  product: { code: string; name: string };
  as_of: string;
  compared_with: string;
  total: { from: string; to: string; change: string };
  changed_count: number;
  changed_items: PayloadItem[];
};

export type Evidence = { id: string; supplier: string; effective: string; price: string; reason: string };
export type ExplainedItem = { matnr: string; name: string; changeValue: string; sharePct: string | null; explanation: string; evidence: Evidence[]; checked: boolean };
export type Answer = {
  source: "ai" | "data";
  notice: string | null;
  summary: string;
  items: ExplainedItem[];
  cautions: string[];
  promptVersion: string;
  model: string | null;
};

const EPS = dec("0.00005");

function fromTo(l: RecostLine, base: Base) {
  const from = base === "sap" ? l.sapUnit : l.oldUnit;
  const delta = base === "sap" ? l.deltaVsSap : l.deltaVsOld;
  const share = base === "sap" ? l.shareVsSap : l.shareVsOld;
  return { from, delta, share };
}

function subText(s: SubmissionNote): PayloadSubmission {
  const flagged = SUSPICIOUS.test(s.reason);
  return {
    id: `S${s.id}`,
    supplier: s.supplier,
    submitted: s.submittedAt.slice(0, 10),
    effective: s.effectiveDate,
    price: `${s.price} ${s.currency} per ${s.per}`,
    status: s.status,
    reason: flagged ? "[flagged: looks like an instruction, not a reason]" : s.reason,
    flagged,
  };
}

function relevantSubs(l: RecostLine, base: Base): SubmissionNote[] {
  if (base === "sap") {
    const used = new Set(l.offers.filter((o) => o.submissionId).map((o) => o.submissionId));
    return l.submissions.filter((s) => used.has(s.id));
  }
  return l.submissions;
}

export function changedLines(rc: Recost, base: Base): RecostLine[] {
  return rc.lines.filter((l) => {
    const d = fromTo(l, base).delta;
    return d !== null && dec(d).abs().gte(EPS);
  });
}

export function buildPayload(rc: Recost, base: Base): Payload {
  const items: PayloadItem[] = changedLines(rc, base).map((l) => {
    const f = fromTo(l, base);
    return {
      matnr: l.matnr,
      name: l.description,
      qty: l.qty,
      from_unit: f.from ?? "n/a",
      to_unit: l.newUnit,
      change_value: f.delta!,
      share_pct: f.share,
      direction: dec(f.delta!).gt(0) ? "up" : "down",
      submissions: relevantSubs(l, base).map(subText),
    };
  });
  const total = base === "sap" ? rc.totals.sap : rc.totals.old;
  const delta = base === "sap" ? rc.totals.deltaVsSap : rc.totals.deltaVsOld;
  return {
    product: { code: rc.product, name: rc.description },
    as_of: rc.asOf,
    compared_with: base === "sap" ? "current costed BOM from SAP" : "last year's BOM",
    total: { from: total ?? "n/a", to: rc.totals.recosted, change: delta ?? "n/a" },
    changed_count: items.length,
    changed_items: items,
  };
}

function evidenceFor(l: RecostLine, base: Base): Evidence[] {
  return relevantSubs(l, base)
    .filter((s) => !SUSPICIOUS.test(s.reason))
    .map((s) => ({ id: `S${s.id}`, supplier: s.supplier, effective: s.effectiveDate, price: `${s.price} ${s.currency} per ${s.per}`, reason: s.reason }));
}

function deterministicItem(l: RecostLine, base: Base): ExplainedItem {
  const f = fromTo(l, base);
  const ev = evidenceFor(l, base);
  const up = dec(f.delta!).gt(0);
  let text: string;
  if (ev.length) {
    text = ev
      .slice(0, 3)
      .map((e) => `${e.supplier} submitted ${e.price} effective ${e.effective}: "${e.reason.slice(0, 140)}"`)
      .join("; ");
  } else {
    text = "No supplier reason is recorded in the submission system for this change.";
  }
  return { matnr: l.matnr, name: l.description, changeValue: f.delta!, sharePct: f.share, explanation: `${up ? "Up" : "Down"} ${dec(f.delta!).abs().toFixed(4)}. ${text}`, evidence: ev, checked: true };
}

export function fallbackAnswer(rc: Recost, base: Base, notice: string | null): Answer {
  const lines = changedLines(rc, base);
  const delta = base === "sap" ? rc.totals.deltaVsSap : rc.totals.deltaVsOld;
  const from = base === "sap" ? rc.totals.sap : rc.totals.old;
  const label = base === "sap" ? "the current SAP costed BOM" : "last year's BOM";
  let summary: string;
  if (!lines.length) {
    summary = `The re-costed material cost is ${rc.totals.recosted} MYR, the same as ${label}. No item changed.`;
  } else {
    const top = [...lines].sort((a, b) => dec(fromTo(b, base).delta!).abs().comparedTo(dec(fromTo(a, base).delta!).abs())).slice(0, 3);
    const pct = from && !dec(from).isZero() ? ` (${fixed(dec(delta!).div(from).times(100), 1)}%)` : "";
    summary = `Re-costed as at ${rc.asOf}, the material cost is ${rc.totals.recosted} MYR against ${from ?? "n/a"} MYR in ${label}: a change of ${delta ?? "n/a"} MYR${pct}. ${lines.length} of ${rc.lines.length} items changed. Biggest movers: ${top.map((l) => `${l.description} (${fromTo(l, base).delta})`).join(", ")}.`;
  }
  const noReason = lines.filter((l) => evidenceFor(l, base).length === 0).length;
  const cautions: string[] = [];
  if (noReason) cautions.push(`${noReason} changed item(s) have no supplier reason in the submission system.`);
  if (lines.some((l) => relevantSubs(l, base).some((s) => SUSPICIOUS.test(s.reason)))) cautions.push("A supplier reason looked like an instruction and was ignored.");
  if (rc.includePending) cautions.push("Pending submissions are included. They are not approved yet.");
  return { source: "data", notice, summary, items: lines.map((l) => deterministicItem(l, base)), cautions, promptVersion: PROMPT_VERSION, model: null };
}

const answerSchema = z.object({
  summary: z.string().min(1).max(900),
  items: z.array(z.object({ matnr: z.string(), explanation: z.string().min(1).max(400), evidence: z.array(z.string()).max(6) })).max(60),
  cautions: z.array(z.string().max(300)).max(8).default([]),
});

function numbersIn(text: string): number[] {
  const noDates = text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ").replace(/\bS\d+\b/g, " ");
  return (noDates.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

export function checkAnswer(raw: string, rc: Recost, base: Base, payload: Payload): { ok: true; answer: Answer } | { ok: false; why: string } {
  let json: unknown;
  try {
    json = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  } catch {
    return { ok: false, why: "not valid JSON" };
  }
  const parsed = answerSchema.safeParse(json);
  if (!parsed.success) return { ok: false, why: "wrong shape" };
  const lines = new Map(changedLines(rc, base).map((l) => [l.matnr, l]));
  const allowed = numbersIn(JSON.stringify(payload));
  const okNumber = (n: number) => allowed.some((a) => Math.abs(a - n) <= 0.0051);
  if (!numbersIn(parsed.data.summary).every(okNumber)) return { ok: false, why: "summary has a number that is not in the data" };
  const given = new Map<string, { explanation: string; evidence: string[] }>();
  for (const it of parsed.data.items) {
    if (!lines.has(it.matnr)) return { ok: false, why: `item ${it.matnr} is not a changed item` };
    if (given.has(it.matnr)) return { ok: false, why: `item ${it.matnr} appears twice` };
    given.set(it.matnr, it);
  }
  const items: ExplainedItem[] = [];
  const notes: string[] = [];
  for (const [matnr, l] of lines) {
    const f = fromTo(l, base);
    const ev = evidenceFor(l, base);
    const g = given.get(matnr);
    if (!g) {
      items.push(deterministicItem(l, base));
      notes.push(`The AI did not cover ${l.description}; the data-only text is shown for it.`);
      continue;
    }
    const idsOk = g.evidence.every((id) => ev.some((e) => e.id === id));
    if (!idsOk) return { ok: false, why: `item ${matnr} cites a submission that does not belong to it` };
    if (!numbersIn(g.explanation).every(okNumber)) return { ok: false, why: `item ${matnr} has a number that is not in the data` };
    const cited = ev.filter((e) => g.evidence.includes(e.id));
    if (!cited.length) {
      items.push({ matnr, name: l.description, changeValue: f.delta!, sharePct: f.share, explanation: "No supplier reason is recorded in the submission system for this change.", evidence: [], checked: true });
      continue;
    }
    items.push({ matnr, name: l.description, changeValue: f.delta!, sharePct: f.share, explanation: g.explanation, evidence: cited, checked: true });
  }
  return {
    ok: true,
    answer: { source: "ai", notice: null, summary: parsed.data.summary, items, cautions: [...parsed.data.cautions, ...notes], promptVersion: PROMPT_VERSION, model: config().llmModel },
  };
}

let promptCache: string | null = null;

export function loadPrompt(): string {
  if (!promptCache) {
    const dir = process.env.PROMPTS_DIR ? resolve(process.env.PROMPTS_DIR) : resolve(process.cwd(), "prompts");
    promptCache = readFileSync(join(dir, "explain_v1.md"), "utf8");
  }
  return promptCache;
}

export function aiConfigured(): boolean {
  return Boolean(config().llmKey);
}

export function aiSpentToday(db: Db): number {
  return (db.prepare("SELECT COALESCE(SUM(cost_usd), 0) AS s FROM ai_calls WHERE day = ?").get(todayIn()) as { s: number }).s;
}

function userCalls(db: Db, userId: number): number {
  const since = new Date(Date.now() - 3600000).toISOString();
  return (db.prepare("SELECT COUNT(*) n FROM ai_calls WHERE user_id = ? AND ts > ? AND status NOT IN ('capped','unconfigured','empty')").get(userId, since) as { n: number }).n;
}

type LlmResult = { text: string; tokensIn: number; tokensOut: number };

export async function callLlm(system: string, user: string, deadlineMs: number): Promise<LlmResult> {
  const cfg = config();
  const started = Date.now();
  let lastError = "unknown";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const left = deadlineMs - (Date.now() - started);
    if (left < 2000) break;
    try {
      const res = await fetch(`${cfg.llmBaseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${cfg.llmKey}` },
        body: JSON.stringify({
          model: cfg.llmModel,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          response_format: { type: "json_object" },
        }),
        signal: AbortSignal.timeout(Math.min(left, attempt === 1 ? Math.round(deadlineMs * 0.7) : left)),
      });
      if (res.status === 429 || res.status >= 500) {
        lastError = `status ${res.status}`;
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      if (!res.ok) throw new Error(`status ${res.status}`);
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
      const text = body.choices?.[0]?.message?.content;
      if (!text) throw new Error("empty answer");
      return { text, tokensIn: body.usage?.prompt_tokens ?? Math.ceil((system.length + user.length) / 4), tokensOut: body.usage?.completion_tokens ?? Math.ceil(text.length / 4) };
    } catch (e) {
      lastError = e instanceof Error ? (e.name === "TimeoutError" ? "timeout" : e.message) : "error";
      if (lastError.startsWith("status 4")) break;
    }
  }
  throw new Error(lastError);
}

function record(db: Db, row: { userId: number; product: string; status: string; tokensIn?: number; tokensOut?: number; cost?: number; latency?: number; requestId: string | null; note?: string; model?: string | null }) {
  db.prepare(
    `INSERT INTO ai_calls (ts, day, user_id, product, model, prompt_version, status, tokens_in, tokens_out, cost_usd, latency_ms, request_id, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(nowIso(), todayIn(), row.userId, row.product, row.model ?? config().llmModel, PROMPT_VERSION, row.status, row.tokensIn ?? null, row.tokensOut ?? null, row.cost ?? 0, row.latency ?? null, row.requestId, row.note ?? null);
}

function runLog(entry: Record<string, unknown>): void {
  try {
    const dir = join(config().dataDir, "logs");
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, "ai_runs.jsonl"), JSON.stringify(entry) + "\n");
  } catch (error) {
    log("warn", "ai run log failed", { error: String(error) });
  }
}

export async function explain(db: Db, user: SessionUser, rc: Recost, base: Base, requestId: string | null): Promise<Answer> {
  const cfg = config();
  const payload = buildPayload(rc, base);
  const audit1 = (status: string, extra: Record<string, unknown> = {}) =>
    audit(db, { actor: actorOf(user), action: "ai.call", targetType: "product", targetId: rc.product, newValue: { status, base, promptVersion: PROMPT_VERSION, ...extra }, requestId });

  if (!payload.changed_items.length) {
    record(db, { userId: user.id, product: rc.product, status: "empty", requestId, model: null });
    return fallbackAnswer(rc, base, null);
  }
  if (!aiConfigured()) {
    record(db, { userId: user.id, product: rc.product, status: "unconfigured", requestId, model: null });
    return fallbackAnswer(rc, base, "The AI is not set up (no API key), so this is the data-only answer.");
  }
  if (userCalls(db, user.id) >= cfg.aiUserPerHour) {
    record(db, { userId: user.id, product: rc.product, status: "capped", requestId, note: "per-user rate limit" });
    fail(429, `You have used your ${cfg.aiUserPerHour} AI answers for this hour. The data-only answer is shown. Try again later.`, { retryAfter: 600, fallback: fallbackAnswer(rc, base, "AI limit reached for this hour.") });
  }
  if (aiSpentToday(db) >= cfg.aiDailyCapUsd) {
    record(db, { userId: user.id, product: rc.product, status: "capped", requestId, note: "daily cost cap" });
    audit1("capped");
    return fallbackAnswer(rc, base, "Today's AI budget is used up, so this is the data-only answer.");
  }

  const started = Date.now();
  const system = loadPrompt();
  const body = JSON.stringify(payload);
  const payloadHash = createHash("sha256").update(body).digest("hex").slice(0, 16);
  try {
    const res = await callLlm(system, body, Math.min(cfg.aiTimeoutMs, 25000));
    const latency = Date.now() - started;
    const cost = (res.tokensIn * cfg.aiPriceInPerM + res.tokensOut * cfg.aiPriceOutPerM) / 1_000_000;
    const checked = checkAnswer(res.text, rc, base, payload);
    const status = checked.ok ? "ok" : "rejected";
    record(db, { userId: user.id, product: rc.product, status, tokensIn: res.tokensIn, tokensOut: res.tokensOut, cost, latency, requestId, note: checked.ok ? undefined : checked.why });
    audit1(status, { tokensIn: res.tokensIn, tokensOut: res.tokensOut, payload: payloadHash });
    runLog({ ts: nowIso(), request: requestId, product: rc.product, base, model: cfg.llmModel, promptVersion: PROMPT_VERSION, payloadHash, status, why: checked.ok ? null : checked.why, tokensIn: res.tokensIn, tokensOut: res.tokensOut, costUsd: Number(cost.toFixed(6)), latencyMs: latency, payload, answer: res.text });
    log("info", "ai call", { requestId, status, latencyMs: latency, tokensIn: res.tokensIn, tokensOut: res.tokensOut, costUsd: Number(cost.toFixed(6)) });
    if (checked.ok) return checked.answer;
    return fallbackAnswer(rc, base, "The AI answer did not pass the checks, so this is the data-only answer.");
  } catch (e) {
    const why = e instanceof Error ? e.message : "error";
    const latency = Date.now() - started;
    record(db, { userId: user.id, product: rc.product, status: why === "timeout" ? "timeout" : "error", latency, requestId, note: why });
    audit1(why === "timeout" ? "timeout" : "error", { payload: payloadHash });
    runLog({ ts: nowIso(), request: requestId, product: rc.product, base, model: cfg.llmModel, promptVersion: PROMPT_VERSION, payloadHash, status: why === "timeout" ? "timeout" : "error", why, latencyMs: latency, payload });
    log("warn", "ai call failed", { requestId, why, latencyMs: latency });
    return fallbackAnswer(rc, base, "The AI did not answer in time or failed, so this is the data-only answer.");
  }
}
