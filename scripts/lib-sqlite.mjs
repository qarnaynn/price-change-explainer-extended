import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export function loadSqlite() {
  const tries = [resolve(".output/server/node_modules/better-sqlite3"), resolve("node_modules/better-sqlite3")];
  for (const t of tries) {
    if (existsSync(t)) return createRequire(import.meta.url)(t);
  }
  return createRequire(import.meta.url)("better-sqlite3");
}

export function dataDir() {
  return resolve(process.env.DATA_DIR ?? "./data");
}
