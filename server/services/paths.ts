import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export function findFolder(base: string, names: string[]): string | null {
  const want = names.map((n) => n.toLowerCase());
  const walk = (dir: string, depth: number): string | null => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) {
        if (want.includes(e.toLowerCase())) return p;
        if (depth < 2) {
          const hit = walk(p, depth + 1);
          if (hit) return hit;
        }
      }
    }
    return null;
  };
  return existsSync(base) ? walk(base, 0) : null;
}

export function findPriceListDir(company: string): string | null {
  return findFolder(company, ["price_lists", "price lists", "pricelists"]);
}
