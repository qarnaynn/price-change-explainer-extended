import { createRequire } from "node:module";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const candidates = [resolve(".output/server/node_modules/bcryptjs"), resolve("node_modules/bcryptjs")];
const found = candidates.find((c) => existsSync(c));
const bcrypt = found ? require(found) : require("bcryptjs");
const file = process.argv[2];
const plain = file ? readFileSync(file, "utf8").replace(/\r?\n$/, "") : (process.env.PASSWORD ?? "");
if (file) rmSync(file, { force: true });
if (plain.length < 12) {
  console.error("Password must be at least 12 characters.");
  process.exit(1);
}
process.stdout.write(bcrypt.hashSync(plain, 10));
