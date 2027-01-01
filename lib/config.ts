// ONE place that reads process.env for the non-protected parts of the app (architecture round 2, 01 Jan 2027).
// Rules: no imports (so it can never be part of an import cycle); every read is LAZY (a function call reads the variable at that moment,
// exactly like the inline `process.env.X` it replaced, so tests that set a variable later still work); the defaults are the ones the old
// code used, byte for byte. Nothing here throws at import time, so the health routes always start. Use `requireConfig` only where a
// missing value must stop the work, and `configProblems` to LIST problems without stopping anything.
// Files that still read process.env directly (protected or RED by docs/delegation/policy.json) are listed in docs/ENV-READS.md.

type Env = Record<string, string | undefined>;
const env = (): Env => process.env;

/** The two historical spellings of "the site address", kept exactly as they were. */
export const DEFAULT_SITE_URL = "https://10bonds.fly.dev";
export const DEFAULT_CANONICAL_HOST = "10bonds.com";

/** SITE_URL as set (no trailing-slash change): what app/layout.tsx used. `??` keeps an empty string as empty. */
export const siteUrlRaw = (): string => env().SITE_URL ?? DEFAULT_SITE_URL;
/** SITE_URL without a trailing slash: what lib/brokers/seo.ts and lib/seo/crawl.ts used. */
export const siteUrl = (): string => siteUrlRaw().replace(/\/$/, "");
/** `https://<CANONICAL_HOST>`; `||` so an empty value falls back to the default (as app/robots.ts did). */
export const canonicalOrigin = (): string => `https://${env().CANONICAL_HOST || DEFAULT_CANONICAL_HOST}`;
/** Where the SEO crawler fetches from: SEO_CRAWL_BASE, else the local server on PORT (default 3000). */
export const seoCrawlBase = (): string => (env().SEO_CRAWL_BASE ?? `http://127.0.0.1:${env().PORT ?? 3000}`).replace(/\/$/, "");

export const isProduction = (): boolean => env().NODE_ENV === "production";
/** Live solving is allowed outside production, or when ALLOW_LIVE_SOLVE=1. */
export const liveSolveAllowed = (): boolean => !isProduction() || env().ALLOW_LIVE_SOLVE === "1";
/** Emergency switch: NIGHT_GUARD=off disables the overnight 503. */
export const nightGuardOff = (): boolean => env().NIGHT_GUARD === "off";
/** READ_METER_OFF=1 turns the read meter off. */
export const readMeterOff = (): boolean => env().READ_METER_OFF === "1";
/** The commit the process runs, for the run manifest (GITHUB_SHA, else FLY_IMAGE_REF, else null). */
export const runCommit = (): string | null => env().GITHUB_SHA ?? env().FLY_IMAGE_REF ?? null;

/** Value of a required variable; throws a clear, secret-free error naming it. Call from the work that needs it, never at import time. */
export function requireConfig(name: string): string {
  const v = env()[name];
  if (v === undefined || v === "") throw new Error(`Missing required environment variable ${name}. Set it in the environment (see docs/ENV-READS.md).`);
  return v;
}

/** Problems with the values this module reads; never throws, never prints a value. Safe to call from a health route. */
export function configProblems(): string[] {
  const out: string[] = [];
  const url = (name: string, v: string | undefined) => { if (v !== undefined && v !== "" && !/^https?:\/\/[^\s/]+/.test(v)) out.push(`${name} is not an http(s) address`); };
  url("SITE_URL", env().SITE_URL);
  url("SEO_CRAWL_BASE", env().SEO_CRAWL_BASE);
  const port = env().PORT;
  if (port !== undefined && port !== "" && !/^\d{1,5}$/.test(port)) out.push("PORT is not a number");
  return out;
}
