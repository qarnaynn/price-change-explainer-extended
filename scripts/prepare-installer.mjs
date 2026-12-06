import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { execPath } from "node:process";

const out = "installer/build/app";
rmSync("installer/build", { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (!existsSync(".output/server/index.mjs")) {
  console.error("Run npm run build first.");
  process.exit(1);
}
cpSync(".output", `${out}/.output`, { recursive: true });
cpSync("prompts", `${out}/prompts`, { recursive: true });
cpSync("scripts", `${out}/scripts`, { recursive: true });
cpSync("sample_data", `${out}/sample_data`, { recursive: true });
cpSync(execPath, `${out}/node.exe`);
console.log("Installer files are in " + out);
