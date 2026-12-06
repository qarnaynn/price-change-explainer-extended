import { createHash } from "node:crypto";
import { defineNitroPlugin } from "nitropack/runtime";
import { removeResponseHeader, setResponseHeader } from "h3";

const BASE = ["default-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'", "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"];

function inlineScriptHashes(parts: string[]): string[] {
  const html = parts.join("");
  const hashes: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const attrs = m[1];
    if (/\bsrc=/.test(attrs)) continue;
    if (/type="application\/json"/.test(attrs)) continue;
    hashes.push(`'sha256-${createHash("sha256").update(m[2]).digest("base64")}'`);
  }
  return hashes;
}

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook("render:html", (html, { event }) => {
    const hashes = inlineScriptHashes([...html.head, ...html.bodyPrepend, ...html.body, ...html.bodyAppend]);
    setResponseHeader(event, "content-security-policy", [`script-src 'self' ${hashes.join(" ")}`.trim(), ...BASE].join("; "));
  });
  nitroApp.hooks.hook("beforeResponse", (event) => {
    removeResponseHeader(event, "x-powered-by");
  });
});
