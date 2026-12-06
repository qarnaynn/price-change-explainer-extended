const SUFFIXES = new Set(["SDN", "BHD", "CO", "LTD", "GMBH", "INC", "JSC", "BERHAD", "CORP", "LIMITED", "PLC"]);

export type VendorMap = Map<string, { name: string }>;

export function tokens(name: string): string[] {
  return (String(name).toUpperCase().match(/[A-Z0-9]+/g) ?? []).filter((w) => !SUFFIXES.has(w));
}

function same(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function matchVendor(raw: string, vendors: VendorMap, candidates: string[] = []): { lifnr: string | null; note: string | null } {
  const pool = candidates.length ? candidates : [...vendors.keys()];
  const want = tokens(raw);
  if (!want.length) return { lifnr: null, note: "empty supplier name" };
  const exact = pool.filter((v) => same(tokens(vendors.get(v)!.name), want));
  if (exact.length === 1) return { lifnr: exact[0], note: null };
  const prefix = pool.filter((v) => same(tokens(vendors.get(v)!.name).slice(0, want.length), want));
  if (prefix.length === 1) return { lifnr: prefix[0], note: null };
  if (prefix.length > 1) return { lifnr: null, note: `supplier name '${raw}' matches more than one vendor` };
  if (candidates.length) {
    const wide = matchVendor(raw, vendors, []);
    if (wide.lifnr) return { lifnr: wide.lifnr, note: `'${raw}' is vendor ${wide.lifnr} but SAP has no price record for it on this item` };
  }
  return { lifnr: null, note: `supplier '${raw}' is not in SAP vendor list (LFA1)` };
}
