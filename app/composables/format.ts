export function money(v: string | null | undefined, places = 4): string {
  if (v === null || v === undefined) return "n/a";
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  return n.toLocaleString("en-MY", { minimumFractionDigits: places, maximumFractionDigits: places });
}

export function signed(v: string | null | undefined, places = 4): string {
  if (v === null || v === undefined) return "n/a";
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  return (n > 0 ? "+" : "") + n.toLocaleString("en-MY", { minimumFractionDigits: places, maximumFractionDigits: places });
}

export function when(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export const FLAG_TEXT: Record<string, string> = {
  large_change: "Large price change",
  no_baseline: "No earlier price to compare",
  cannot_compare: "Could not compare (no exchange rate)",
  currency_changed: "Currency changed",
  not_in_sap: "Supplier or item not in SAP",
};

export const STATUS_TEXT: Record<string, string> = {
  pending: "Waiting for approval",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

export const ROLE_TEXT: Record<string, string> = {
  supplier: "Supplier",
  item_manager: "Item manager",
  procurement: "Procurement",
  admin: "Administrator",
};
