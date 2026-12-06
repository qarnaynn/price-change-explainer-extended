import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const run = (args) => {
  const r = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", args, { stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run(["vitest", "run", "--project", "unit"]);
if (!existsSync(".output/server/index.mjs")) run(["nuxt", "build"]);
run(["vitest", "run", "--project", "e2e"]);
