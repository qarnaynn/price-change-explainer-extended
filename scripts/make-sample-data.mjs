import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    exports: { type: "string" },
    company: { type: "string" },
    out: { type: "string", default: "sample_data" },
    products: { type: "string", default: "200001,200004,200008" },
  },
});

if (!values.exports || !values.company) {
  console.error("usage: node scripts/make-sample-data.mjs --exports <dir> --company <dir> [--out sample_data] [--products 200001,200004,200008]");
  process.exit(1);
}

const products = new Set(values.products.split(",").map((s) => s.trim()).filter(Boolean));
if (products.size > 3) {
  console.error("at most 3 products");
  process.exit(1);
}

const strip = (s) => String(s).trim().replace(/^0+/, "") || "0";
const decode = (path) => new TextDecoder("windows-1252").decode(readFileSync(path));
const encode = (text) => Buffer.from([...text].map((c) => (c.charCodeAt(0) > 255 ? "?" : c)).join(""), "latin1");

function find(base, names) {
  const want = names.map((n) => n.toLowerCase());
  const walk = (dir, depth) => {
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
  return walk(base, 0);
}

const exportsDir = resolve(values.exports);
const companyDir = resolve(values.company);
const out = resolve(values.out);

const bomLines = decode(join(exportsDir, "SAP_EXPORT_BOM.csv")).split(/\r?\n/);
const parts = new Set();
for (const line of bomLines) {
  const c = line.split(";").map((x) => x.trim());
  if (/^\d+$/.test(c[0]) && products.has(strip(c[0]))) parts.add(strip(c[3]));
}

function keep(line, kind) {
  const c = line.split(";").map((x) => x.trim());
  const first = c[0] ?? "";
  if (!/^\d+$/.test(first)) {
    if (first === "*" && (kind === "bom" || kind === "costed")) return [...products].some((p) => line.includes(p));
    return first !== "**";
  }
  if (kind === "bom" || kind === "costed") return products.has(strip(first));
  if (kind === "conditions") return parts.has(strip(c[2]));
  return true;
}

function filterCsv(name, kind) {
  const lines = decode(join(exportsDir, name)).split("\r\n");
  writeFileSync(join(out, "exports", name), encode(lines.filter((l) => keep(l, kind)).join("\r\n")));
}

function filterMara(name) {
  const lines = decode(join(exportsDir, name)).split("\r\n");
  const kept = lines.filter((l) => {
    const c = l.split("\t");
    if (c.length > 2 && /^\d+$/.test(c[0].trim())) return parts.has(strip(c[0])) || products.has(strip(c[0]));
    return true;
  });
  writeFileSync(join(out, "exports", name), encode(kept.join("\r\n")));
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "exports"), { recursive: true });
mkdirSync(join(out, "company_files", "price_lists"), { recursive: true });
mkdirSync(join(out, "company_files", "Old Product Bom"), { recursive: true });

filterCsv("SAP_EXPORT_BOM.csv", "bom");
filterCsv("SAP_EXPORT_COSTED_BOM.csv", "costed");
filterCsv("SAP_EXPORT_PRICE_CONDITIONS.csv", "conditions");
filterMara("SE16_MARA.txt");
copyFileSync(join(exportsDir, "SE16_LFA1.txt"), join(out, "exports", "SE16_LFA1.txt"));
copyFileSync(join(exportsDir, "SE16_TCURR.txt"), join(out, "exports", "SE16_TCURR.txt"));

const pl = find(companyDir, ["price_lists", "price lists", "pricelists"]);
const ob = find(companyDir, ["Old Product Bom", "old_product_bom", "old bom"]);
for (const f of readdirSync(pl).sort()) {
  const m = /^PriceList_(\d{6})_/.exec(f);
  if (m && parts.has(m[1]) && f.endsWith(".xlsx")) copyFileSync(join(pl, f), join(out, "company_files", "price_lists", f));
}
for (const f of readdirSync(ob).sort()) {
  const m = /^OldBOM_[^_]+_(\d{6})_/.exec(f);
  if (m && products.has(m[1]) && f.endsWith(".xlsx")) copyFileSync(join(ob, f), join(out, "company_files", "Old Product Bom", f));
}

for (const d of ["exports", "company_files/price_lists", "company_files/Old Product Bom"]) {
  console.log(d, existsSync(join(out, d)) ? readdirSync(join(out, d)).length : 0, "files");
}
