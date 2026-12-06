export const PRICE_RE = /^\d{1,9}(\.\d{1,6})?$/;

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function reasonProblem(reason: string): string | null {
  const t = reason.trim().replace(/\s+/g, " ");
  if (t.length < 10) return "Give a reason of at least 10 characters.";
  if (t.length > 500) return "Keep the reason under 500 characters.";
  const words = t.match(/[\p{L}]{2,}/gu) ?? [];
  if (words.length < 2) return "Write the reason in words, for example 'Raw material cost up 8%'.";
  if (/^(.)\1+$/.test(t.replace(/\s/g, ""))) return "That does not look like a reason.";
  if (/^(n\/?a|none|nil|tbc|tba|no reason|no change|not sure)\b/i.test(t) && t.length < 20) return "Say what changed and why.";
  return null;
}

export function priceProblem(price: string): string | null {
  const t = price.trim();
  if (!t) return "Enter the price.";
  if (!PRICE_RE.test(t)) return "Enter the price as a number with up to 6 decimals, for example 1.8250.";
  if (!(Number(t) > 0)) return "The price must be more than zero.";
  return null;
}
