/**
 * Tiny logger (observability, 01 Jan 2027). One JSON line per event on stdout/stderr, so `fly logs` can be filtered with grep/jq.
 * Levels: debug < info < warn < error. LOG_LEVEL picks the lowest shown (default "info"; an unknown value means "info").
 * Never logs secrets: values under keys that look secret, and passwords inside URLs, are replaced before printing. No database, no network.
 */
export type LogLevel = "debug" | "info" | "warn" | "error";
const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SECRET_KEY = /pass(word)?|secret|token|api[-_]?key|authorization|cookie|session|database_url|connection|signature|hmac/i;

export function currentLevel(env: Record<string, string | undefined> = process.env): LogLevel {
  const v = (env.LOG_LEVEL ?? "").toLowerCase();
  return v in ORDER ? (v as LogLevel) : "info";
}
/** Hides credentials in a URL-like string: scheme://user:pass@host becomes scheme://***@host. */
export function scrubText(s: string): string {
  return s.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, "$1***@");
}
/** Copy of the fields that is safe to print: secret-looking keys are masked, strings scrubbed, depth and length limited. Pure. */
export function safeFields(v: unknown, depth = 0): unknown {
  if (v == null || typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return scrubText(v).slice(0, 500);
  if (v instanceof Error) return { name: v.name, message: scrubText(v.message).slice(0, 500) };
  if (depth >= 3) return "[deep]";
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => safeFields(x, depth + 1));
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 30)) out[k] = SECRET_KEY.test(k) ? "[hidden]" : safeFields(x, depth + 1);
    return out;
  }
  return String(v);
}
/** The line that would be printed, or null when the level is below the threshold. Pure (testable). */
export function formatLine(level: LogLevel, event: string, fields?: Record<string, unknown>, now = new Date(), env: Record<string, string | undefined> = process.env): string | null {
  if (ORDER[level] < ORDER[currentLevel(env)]) return null;
  return JSON.stringify({ t: now.toISOString(), level, event, ...(safeFields(fields ?? {}) as Record<string, unknown>) });
}
function emit(level: LogLevel, event: string, fields?: Record<string, unknown>) {
  const line = formatLine(level, event, fields);
  if (line === null) return;
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
}
export const log = {
  debug: (event: string, fields?: Record<string, unknown>) => emit("debug", event, fields),
  info: (event: string, fields?: Record<string, unknown>) => emit("info", event, fields),
  warn: (event: string, fields?: Record<string, unknown>) => emit("warn", event, fields),
  error: (event: string, fields?: Record<string, unknown>) => emit("error", event, fields),
};
