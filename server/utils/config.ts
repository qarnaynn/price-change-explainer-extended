import { resolve } from "node:path";

function str(name: string, fallback: string): string {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

function num(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && process.env[name] !== undefined && process.env[name] !== "" ? v : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export function config() {
  return {
    production: process.env.NODE_ENV === "production",
    dataDir: resolve(str("DATA_DIR", "./data")),
    timezone: str("APP_TIMEZONE", "Asia/Kuala_Lumpur"),
    cookieSecure: bool("COOKIE_SECURE", false),
    sessionTtlHours: num("SESSION_TTL_HOURS", 8),
    logLevel: str("LOG_LEVEL", "info"),
    maxBodyBytes: num("MAX_BODY_BYTES", 65536),
    largeChangePct: num("LARGE_CHANGE_PCT", 30),
    maxFailedLogins: num("MAX_FAILED_LOGINS", 5),
    lockMinutes: num("LOCK_MINUTES", 15),
    ipRatePerMinute: num("IP_RATE_PER_MINUTE", 120),
    userRatePerMinute: num("USER_RATE_PER_MINUTE", 900),
    loginRatePerMinute: num("LOGIN_RATE_PER_MINUTE", 20),
    bootstrapUsername: str("BOOTSTRAP_ADMIN_USERNAME", ""),
    bootstrapPassword: str("BOOTSTRAP_ADMIN_PASSWORD", ""),
    bootstrapPasswordHash: str("BOOTSTRAP_ADMIN_PASSWORD_HASH", ""),
    seedDemo: bool("SEED_DEMO", false),
    legacyExportDir: str("LEGACY_EXPORT_DIR", ""),
    legacyCompanyDir: str("LEGACY_COMPANY_DIR", ""),
    autoImport: bool("AUTO_IMPORT", true),
    llmKey: str("LLM_API_KEY", ""),
    llmBaseUrl: str("LLM_BASE_URL", "https://api.openai.com/v1"),
    llmModel: str("LLM_MODEL", "gpt-6-luna"),
    aiTimeoutMs: num("AI_TIMEOUT_MS", 20000),
    aiDailyCapUsd: num("AI_DAILY_CAP_USD", 2),
    aiUserPerHour: num("AI_USER_PER_HOUR", 20),
    aiPriceInPerM: num("AI_PRICE_IN_PER_M", 0.1),
    aiPriceOutPerM: num("AI_PRICE_OUT_PER_M", 0.5),
    anonymiseAfterDays: num("ANONYMISE_AFTER_DAYS", 365),
  };
}

export type Config = ReturnType<typeof config>;
