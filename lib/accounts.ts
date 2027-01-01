import { emailConfigured } from "./emailDomainState";
import { makeSettingsCache } from "./settingsCache";
import { purgeUnconfirmed } from "./unconfirmedPurge";
import postgres from "postgres";
import { metered } from "./readMeter";
import { retryOnConnection, retrying } from "./dbRetry";
import { accountsUrl } from "./pgUrl";
import type { Tier } from "./types";
import { ensureConstraints } from "./dbConstraints";
import { ensureLinks } from "./dbLinks";
import { makeBuffer, onWindowFlush, onWindowRefresh } from "./idleWindow";

// Accounts live in schema "app" of the 10BONDS database, written with their own login
// (ACCOUNTS_DATABASE_URL). The bond copy keeps its separate read-only login.
let sql: ReturnType<typeof postgres> | null = null;
let ready: Promise<void> | null = null;

export function accountsConfigured(): boolean {
  return Boolean(process.env.ACCOUNTS_DATABASE_URL);
}

function db() {
  const url = process.env.ACCOUNTS_DATABASE_URL;
  if (!url) throw new Error("Accounts are not connected yet.");
  sql ??= metered(retrying(postgres(accountsUrl(url, process.env.DATABASE_URL), { ssl: url.includes("localhost") ? false : "require", max: 8, idle_timeout: 20, prepare: false, onnotice: () => {} }), "accounts"), "accounts");   // 13 Dec 2026: read meter (lib/readMeter.ts)
  // Setup is additive and repeatable, so a database that is still waking up gets the whole of it again.
  const client = sql;
  ready ??= retryOnConnection(() => setupLocked(client), "accounts setup").catch((e) => {
    ready = null;
    throw e;
  });
  return { sql, ready };
}

// Two processes starting at once (two machines, or parallel test files) both ran "create table if not exists" and one
// failed with "duplicate key ... pg_type_typname_nsp_index". One setup at a time, across processes, on one connection.
// Defect 10B-0001 (12 Nov 2026): the first version waited without limit on pg_advisory_lock through Neon's pooler. The pooler
// (transaction mode) keeps the server connection after the client leaves, so the lock was never released and the next
// start (the new machine of the 11 Nov release) waited forever: its pages never rendered and the deploy timed out.
// Now: the lock uses the direct (non-pooler) host, so closing the connection really releases it; it is only tried, for at
// most SETUP_LOCK_WAIT_MS; it is released explicitly; and if it cannot be had, setup runs anyway (it is additive and repeatable).
const SETUP_LOCK = 7_240_001;
export const SETUP_LOCK_WAIT_MS = 20_000;

/** The same database address without Neon's "-pooler" host suffix (session locks need a real session). */
export function directDbUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hostname = u.hostname.replace(/-pooler(?=\.)/, "");
    return u.toString();
  } catch {
    return raw;
  }
}

async function setupLocked(sql: ReturnType<typeof postgres>, waitMs = SETUP_LOCK_WAIT_MS) {
  const url = process.env.ACCOUNTS_DATABASE_URL!;
  const lock = postgres(directDbUrl(accountsUrl(url, process.env.DATABASE_URL)), { ssl: url.includes("localhost") ? false : "require", max: 1, prepare: false, connect_timeout: 10, onnotice: () => {} });
  let held = false;
  try {
    const deadline = Date.now() + waitMs;
    for (;;) {
      const [r] = await lock<{ ok: boolean }[]>`select pg_try_advisory_lock(${SETUP_LOCK}) as ok`;
      if (r?.ok) { held = true; break; }
      if (Date.now() >= deadline) { console.error("[accounts] setup lock busy, running setup without it"); break; }
      await new Promise((res) => setTimeout(res, 250));
    }
  } catch (e) {
    console.error("[accounts] setup lock unavailable, running setup without it:", (e as { code?: string }).code ?? (e as Error).message.slice(0, 80));
  }
  try {
    await setup(sql);
  } finally {
    if (held) await lock`select pg_advisory_unlock(${SETUP_LOCK})`.catch(() => {});
    await lock.end({ timeout: 5 }).catch(() => {});
  }
}

/** Test hook: setup with a short lock wait. */
export async function setupLockedForTest(waitMs: number) {
  await setupLocked(db().sql, waitMs);
}

// Tables are created and extended additively; nothing is ever dropped here.
async function setup(sql: ReturnType<typeof postgres>) {
  await sql`
    create table if not exists app.users (
      id bigserial primary key,
      email text not null unique,
      password_hash text not null,
      plan text not null default 'free' check (plan in ('free','plus','premium')),
      created_at timestamptz not null default now(),
      last_login_at timestamptz
    )`;
  await sql`alter table app.users add column if not exists username text`;
  await sql`alter table app.users add column if not exists terms_version text`;
  await sql`alter table app.users add column if not exists terms_accepted_at timestamptz`;
  await sql`alter table app.users add column if not exists email_verified_at timestamptz`;
  // Newsletter: explicit opt-in only (box unticked by default). The time and place of the consent are kept as proof.
  await sql`alter table app.users add column if not exists newsletter_opt_in boolean not null default false`;
  await sql`alter table app.users add column if not exists newsletter_consent_at timestamptz`;
  await sql`alter table app.users add column if not exists newsletter_consent_source text`;
  await sql`alter table app.users add column if not exists newsletter_unsubscribed_at timestamptz`;
  // Language of the site the account was confirmed on: the weekly e-mail is written in it.
  await sql`alter table app.users add column if not exists email_lang text`;
  await sql`alter table app.users add column if not exists premium_until timestamptz`;
  await sql`alter table app.users add column if not exists stats_bonus_at timestamptz`;
  await sql`alter table app.users add column if not exists stats_bonus_visitor text`;
  await sql`create unique index if not exists users_stats_bonus_visitor_key on app.users (stats_bonus_visitor) where stats_bonus_visitor is not null`;
  // Sessions issued before this moment are refused (set on logout and password change/reset).
  await sql`alter table app.users add column if not exists sessions_valid_after timestamptz`;
  // Sign-in lock (lib/loginLockout.ts): failed passwords on this account in the current 15-minute window. Kept here so a server restart does not clear a lock.
  await sql`alter table app.users add column if not exists login_fail_count integer not null default 0`;
  await sql`alter table app.users add column if not exists login_fail_window_start timestamptz`;
  // Paid plans (Stripe). The plan column follows the subscription; these keep the link to Stripe.
  await sql`alter table app.users add column if not exists stripe_customer_id text`;
  await sql`alter table app.users add column if not exists stripe_subscription_id text`;
  await sql`alter table app.users add column if not exists subscription_status text`;
  await sql`alter table app.users add column if not exists subscription_renews_at timestamptz`;
  await sql`alter table app.users add column if not exists subscription_cancel_at_end boolean`;
  await sql`alter table app.users add column if not exists subscription_interval text`;
  // Two-factor login (authenticator app), used by the admin account.
  await sql`alter table app.users add column if not exists totp_secret text`;
  await sql`alter table app.users add column if not exists totp_pending_secret text`;
  await sql`alter table app.users add column if not exists totp_backup text`;
  await sql`alter table app.users add column if not exists totp_last_step bigint`;
  await sql`alter table app.users add column if not exists totp_enabled_at timestamptz`;
  // When a paid plan first started (for the daily "new paying users" count). Older paid accounts get their sign-up day.
  await sql`alter table app.users add column if not exists first_paid_at timestamptz`;
  await sql`update app.users set first_paid_at = created_at where first_paid_at is null and stripe_subscription_id is not null and plan <> 'free'`;
  // Plan 4 (Pro, for approved professionals). Widen the allowed values; existing rows are untouched.
  await sql`alter table app.users drop constraint if exists users_plan_check`;
  await sql`alter table app.users add constraint users_plan_check check (plan in ('free','plus','premium','pro'))`.catch(() => {});
  // Small settings the app makes for itself (for example the Stripe webhook signing key).
  await sql`create table if not exists app.settings (key text primary key, value text not null, updated_at timestamptz not null default now())`;
  // One-month Premium trial codes made by the admin. A code is used once.
  await sql`
    create table if not exists app.trial_codes (
      code text primary key,
      days integer not null default 30,
      note text,
      created_at timestamptz not null default now(),
      created_by bigint references app.users(id) on delete set null,
      redeemed_by bigint references app.users(id) on delete set null,
      redeemed_at timestamptz
    )`;
  await sql`create unique index if not exists users_username_key on app.users (lower(username))`;
  // Usage events: only written for visitors who accepted usage stats. No IP address is stored.
  await sql`
    create table if not exists app.events (
      id bigserial primary key,
      at timestamptz not null default now(),
      visitor_id text not null,
      user_id bigint references app.users(id) on delete set null,
      kind text not null,
      path text,
      detail jsonb
    )`;
  await sql`create index if not exists events_at_idx on app.events (at)`;
  // One row per browser that allowed statistics. The code (user001, user002, ...) is the number of the row; no name or
  // e-mail is ever stored against it. Country comes from a request header or, failing that, an estimate from the browser's timezone.
  await sql`
    create table if not exists app.visitors (
      code_no bigserial unique,
      visitor_id text primary key,
      first_seen timestamptz not null default now(),
      last_seen timestamptz not null default now(),
      visits integer not null default 1,
      country text,
      country_source text,
      device text,
      lang text,
      referrer text,
      first_path text
    )`;
  // Cookieless counts for visitors who did not allow statistics: day, page, country and a number. Nothing that identifies anyone.
  await sql`
    create table if not exists app.daily_counts (
      day date not null,
      kind text not null,
      path text not null,
      country text not null,
      n integer not null default 0,
      primary key (day, kind, path, country)
    )`;
  await sql`alter table app.users add column if not exists country text`;
  await sql`alter table app.users add column if not exists country_source text`;
  // Proof of the first-use agreement for the portfolio builder: who (account or browser), which wording, when.
  await sql`
    create table if not exists app.consents (
      id bigserial primary key,
      user_id bigint,
      visitor_id text,
      kind text not null,
      version text not null,
      lang text not null,
      text_shown text not null,
      accepted_at timestamptz not null default now()
    )`;
  await sql`create index if not exists consents_user_idx on app.consents (user_id, kind, version)`;
  // Best bonds by duration step and rating step, rebuilt from public_bonds each time a new copy arrives (lib/bestTable.ts).
  await sql`
    create table if not exists app.best_bonds (
      duration numeric not null,
      level integer not null,
      rank integer not null,
      isin text not null,
      bond jsonb not null,
      primary key (duration, level, rank)
    )`;
  // Weekly lowest and highest yield of each bond (lib/priceHistory.ts): the copy holds today's yield only, so the
  // site keeps its own history for the 52-week price high (the lowest yield, repriced today). About 60 weeks are kept.
  await sql`
    create table if not exists app.bond_price_weeks (
      isin text not null,
      week date not null,
      min_ytm real not null,
      max_ytm real not null,
      primary key (isin, week)
    )`;
  await sql`delete from app.bond_price_weeks where week < current_date - 420`;
  // Daily yield and indicative price of each shown bond (lib/priceHistory.ts), for the 1-week and 1-month moves on the
  // admin Price drops page. About 40 days are kept.
  await sql`
    create table if not exists app.bond_daily_prices (
      as_of date not null,
      isin text not null,
      ytm real not null,
      price real,
      primary key (as_of, isin)
    )`;
  await sql`delete from app.bond_daily_prices where as_of < current_date - 40`;
  await sql`create index if not exists events_kind_at_idx on app.events (kind, at)`;
  // Lookups by account (data export, account deletion) and by Stripe customer (payment webhooks).
  await sql`create index if not exists events_user_idx on app.events (user_id) where user_id is not null`;
  await sql`create index if not exists users_stripe_customer_idx on app.users (stripe_customer_id) where stripe_customer_id is not null`;
  // Weekly search allowance (lib/searchQuota.ts): one row per counted search. Kept 30 days.
  await sql`
    create table if not exists app.search_usage (
      id bigserial primary key,
      user_id bigint not null references app.users(id) on delete cascade,
      kind text not null check (kind in ('single','portfolio')),
      at timestamptz not null default now()
    )`;
  await sql`create index if not exists search_usage_user_idx on app.search_usage (user_id, kind, at)`;
  // Every foreign key has an index on its columns, so deleting a user or looking up their codes never scans a whole table.
  await sql`create index if not exists trial_codes_created_by_idx on app.trial_codes (created_by)`;
  await sql`create index if not exists trial_codes_redeemed_by_idx on app.trial_codes (redeemed_by)`;
  await sql`delete from app.search_usage where at < now() - interval '30 days'`;
  // "Refresh prices" requests from the admin page. The main app (which owns the bond prices) reads this table,
  // runs its own refresh and copy, then marks the row done. The public site never calls the main app.
  await sql`
    create table if not exists app.refresh_requests (
      id bigserial primary key,
      requested_at timestamptz not null default now(),
      requested_by text,
      status text not null default 'pending' check (status in ('pending','running','done','failed')),
      picked_up_at timestamptz,
      finished_at timestamptz,
      note text
    )`;
  // Evidence for every published assessment (what was shown, from what, with which model version) and the issuers'
  // requests to correct a factual error. Written by lib/assessments.ts, read on /admin/assessments.
  await sql`
    create table if not exists app.assessment_evidence (
      id bigserial primary key,
      isin text not null,
      model_version text not null,
      as_of text not null,
      source text not null,
      calculation jsonb not null,
      published_at timestamptz not null default now(),
      unique (isin, model_version, as_of)
    )`;
  await sql`
    create table if not exists app.correction_requests (
      id bigserial primary key,
      isin text,
      name text not null,
      email text not null,
      message text not null,
      requested_at timestamptz not null default now(),
      status text not null default 'open' check (status in ('open','done','rejected'))
    )`;
  // The main app's export login must be able to read and update this one table (nothing else in schema app).
  await sql`grant usage on schema app to public`.catch(() => {});
  await sql`grant select, update on app.refresh_requests to public`.catch(() => {});
  // Keep 13 months of usage history.
  await sql`delete from app.events where at < now() - interval '13 months'`;
  await sql`delete from app.visitors where last_seen < now() - interval '13 months'`;
  // The admin account made before confirmation e-mails existed holds its address already: count it as confirmed,
  // so turning e-mails on never locks the owner out of the admin pages.
  if (ADMIN_EMAILS.length) {
    await sql`update app.users set email_verified_at = created_at
      where email in ${sql(ADMIN_EMAILS)} and email_verified_at is null and created_at < '2026-10-20T00:00:00Z'`;
    // The owner's own browsing never counts in the site stats or search counters.
    await sql`delete from app.events where visitor_id in (
      select distinct e.visitor_id from app.events e join app.users u on u.id = e.user_id where u.email in ${sql(ADMIN_EMAILS)})`;
    await sql`delete from app.search_usage where user_id in (select id from app.users where email in ${sql(ADMIN_EMAILS)})`;
  }
  // Never-confirmed, never-paid accounts older than 30 days: removed only when PRIVACY_PURGE_UNCONFIRMED=on (off by default).
  await purgeUnconfirmed(sql, ADMIN_EMAILS);
  await indexLazyForeignKeys(sql);
  await ensureLinks(sql);
  await ensureConstraints(sql); // owner-gated, off by default (lib/dbConstraints.ts)
}

/**
 * Tables other modules create on first use (slider snapshots, guides, discount codes) get the index on each foreign
 * key here at start-up too, when they already exist, so a release indexes them at once instead of on first use.
 * The same statements stay in those modules for a new, empty database.
 */
export const LAZY_FK_INDEXES: [table: string, index: string, column: string][] = [
  ["discount_codes", "discount_codes_user_id_idx", "user_id"],
  ["discount_codes", "discount_codes_created_by_idx", "created_by"],
  ["efficient_portfolio_jobs", "efficient_portfolio_jobs_snapshot_idx", "snapshot_id"],
  ["efficient_portfolio_holdings", "efficient_portfolio_holdings_bond_code_idx", "bond_code"],
  ...Array.from({ length: 10 }, (_, i): [string, string, string] => ["efficient_portfolio_positions", `efficient_portfolio_positions_bond_${i + 1}_idx`, `bond_${i + 1}`]),
  ["seo_guides", "seo_guides_author_idx", "author_id"],
  ["seo_guides", "seo_guides_reviewer_idx", "reviewer_id"],
  ["seo_guide_log", "seo_guide_log_guide_idx", "guide_id"],
  ["seo_shares", "seo_shares_guide_idx", "guide_id"],
  ["seo_guide_backups", "seo_guide_backups_guide_idx", "guide_id"],
];

async function indexLazyForeignKeys(sql: ReturnType<typeof postgres>) {
  for (const [table, index, column] of LAZY_FK_INDEXES) {
    const [r] = await sql`select to_regclass(${"app." + table}) as t`;
    if (r?.t) await sql.unsafe(`create index if not exists ${index} on app.${table} (${column})`);
  }
}

type Plan = Exclude<Tier, "visitor">;
/** What the account pays for. Pro gives everything Premium gives in the bond search, plus the professional tool. */
export type StoredPlan = Plan | "pro";
/** `plan` is what the user gets now: Premium while a trial runs, otherwise the plan they hold. */
export type User = {
  id: number;
  email: string;
  username: string | null;
  plan: Plan;
  storedPlan: StoredPlan;
  premiumUntil: string | null;
  emailVerified: boolean;
  /** Address not confirmed yet (e-mails on, not admin): treated as a visitor (names and ISINs blurred) until it is. */
  confirmBlocked: boolean;
  isAdmin: boolean;
  /** Test admin of the link check: admin pages open for reading (GET), every other request is treated as an ordinary account. */
  readOnly?: boolean;
  /** Admin pages: only with two-factor login done ("ok"). "setup" = not set up yet, "needed" = code not entered this browser. */
  adminState?: "ok" | "setup" | "needed";
  /** The admin chose "Admin no": the site treats them as an ordinary signed-in customer until they switch back. */
  asUser?: boolean;
  twoFactorOn: boolean;
  /** Sessions issued before this time (ms) are no longer valid. */
  sessionsValidAfter?: number | null;
  /** Opted in to the newsletter (and has not unsubscribed since). */
  newsletter: boolean;
  stripeCustomerId: string | null;
  subscription: { status: string; renewsAt: string | null; cancelAtEnd: boolean; interval: "month" | "year" | null } | null;
};

import { OWNER_EMAILS } from "./ownerExclusion";
import { READONLY_ADMIN_EMAIL } from "./linkCheckAccounts";

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS ?? "1903978@gmail.com")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

type UserRow = {
  id: string; email: string; username: string | null; plan: StoredPlan; premium_until: Date | null; email_verified_at: Date | null;
  created_at?: Date | null;
  totp_enabled_at?: Date | null;
  newsletter_opt_in?: boolean | null;
  sessions_valid_after?: Date | null;
  stripe_customer_id?: string | null; subscription_status?: string | null; subscription_renews_at?: Date | null; subscription_cancel_at_end?: boolean | null; subscription_interval?: string | null;
};
function isAdminRow(r: UserRow): boolean {
  return ADMIN_EMAILS.includes(r.email.trim().toLowerCase()) && (r.email_verified_at !== null || !emailConfigured());
}
/** The read-only test admin of the link check (lib/linkCheckAccounts.ts): sees the admin pages, can change nothing. It must be confirmed first. */
function isReadOnlyAdminRow(r: UserRow): boolean {
  return r.email.trim().toLowerCase() === READONLY_ADMIN_EMAIL && r.email_verified_at !== null;
}

/** Forgets the usage events of one browser (used for the owner's devices, so their visits never count). */
export async function forgetVisitor(visitorId: string): Promise<void> {
  await eventBuffer.drop((b) => b.rows.some((r) => r.visitorId === visitorId));   // events still waiting for the window are dropped, a write already running finishes first
  const sql = await accountsSql();
  await sql.begin(async (tx) => {
    await tx`delete from app.events where visitor_id = ${visitorId}`;
    await tx`delete from app.visitors where visitor_id = ${visitorId}`;
  });
}

/** Cookie set on every device that opens the admin page: events from that browser are never recorded, even signed out. */
export const OWNER_COOKIE = "tb_owner";

/** How long a new account may be used before its e-mail address must be confirmed. */

const USER_COLS = "id, email, username, plan, premium_until, email_verified_at, created_at, totp_enabled_at, newsletter_opt_in, sessions_valid_after, stripe_customer_id, subscription_status, subscription_renews_at, subscription_cancel_at_end, subscription_interval";

export function toUser(r: UserRow, now = Date.now()): User {
  const readOnly = isReadOnlyAdminRow(r);
  const admin = isAdminRow(r) || readOnly;
  const trial = r.premium_until !== null && new Date(r.premium_until).getTime() > now;
  const emailVerified = r.email_verified_at !== null;
  return {
    id: Number(r.id),
    sessionsValidAfter: r.sessions_valid_after ? new Date(r.sessions_valid_after).getTime() : null,
    email: r.email,
    username: r.username,
    // The admin has every plan's features and is never charged.
    plan: admin || trial || r.plan === "pro" ? "premium" : r.plan,
    storedPlan: r.plan,
    premiumUntil: r.premium_until ? new Date(r.premium_until).toISOString() : null,
    emailVerified,
    confirmBlocked: !emailVerified && !admin && emailConfigured(),
    // Admin needs the address to be confirmed once confirmation e-mails are switched on. Until then the one
    // account holding the admin address is admin (an address can be used by one account only).
    isAdmin: admin,
    readOnly,
    twoFactorOn: Boolean(r.totp_enabled_at),
    newsletter: r.newsletter_opt_in === true,
    stripeCustomerId: r.stripe_customer_id ?? null,
    subscription: r.subscription_status
      ? { status: r.subscription_status, renewsAt: r.subscription_renews_at ? new Date(r.subscription_renews_at).toISOString() : null, cancelAtEnd: r.subscription_cancel_at_end === true, interval: r.subscription_interval === "year" ? "year" : r.subscription_interval === "month" ? "month" : null }
      : null,
  };
}

/** 3-24 characters: letters, digits, dot, dash, underscore. */
export function normaliseUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const u = raw.trim();
  return /^[A-Za-z0-9._-]{3,24}$/.test(u) ? u : null;
}

/** A username made from the e-mail's first part plus a short random tail, for sign-ups that do not ask for one. */
export function generateUsername(email: string): string {
  const base = (email.split("@")[0] ?? "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 14) || "user";
  const tail = Math.random().toString(36).slice(2, 8);
  return `${base}-${tail}`.slice(0, 24).padEnd(3, "x");
}

export function normaliseEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  // Plain address characters only (letters, digits and . _ % + ' - in the name, letters, digits, dots and hyphens in the domain; no angle brackets, quotes or spaces).
  return e.length <= 254 && /^[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)*\.[\p{L}]{2,}$/u.test(e) ? e : null;
}

export async function createUser(email: string, username: string, passwordHash: string, termsVersion: string, newsletter = false): Promise<User | "email-taken" | "username-taken"> {
  const { sql, ready } = db();
  await ready;
  const taken = await sql<{ email: string }[]>`
    select email from app.users where email = ${email} or lower(username) = lower(${username})`;
  if (taken.some((t) => t.email === email)) return "email-taken";
  if (taken.length) return "username-taken";
  try {
    const rows = await sql<UserRow[]>`
      insert into app.users (email, username, password_hash, terms_version, terms_accepted_at, newsletter_opt_in, newsletter_consent_at, newsletter_consent_source)
      values (${email}, ${username}, ${passwordHash}, ${termsVersion}, now(), ${newsletter}, ${newsletter ? new Date() : null}, ${newsletter ? "signup" : null})
      returning ${sql.unsafe(USER_COLS)}`;
    return toUser(rows[0]);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return String((e as Error).message).includes("username") ? "username-taken" : "email-taken";
    throw e;
  }
}

/** Newsletter on or off. Switching on records a fresh consent; switching off records the unsubscribe. */
export async function setNewsletter(userId: number, on: boolean, source: "profile" | "unsubscribe-link"): Promise<boolean> {
  const { sql, ready } = db();
  await ready;
  const r = on
    ? await sql`update app.users set newsletter_opt_in = true, newsletter_consent_at = now(), newsletter_consent_source = ${source}, newsletter_unsubscribed_at = null where id = ${userId}`
    : await sql`update app.users set newsletter_opt_in = false, newsletter_unsubscribed_at = now() where id = ${userId}`;
  return r.count === 1;
}

/** Remembers the site language of an account (en, it, fr, de), for the weekly e-mail. */
export async function setEmailLang(userId: number, lang: string) {
  const { sql, ready } = db();
  await ready;
  await sql`update app.users set email_lang = ${lang} where id = ${userId}`;
}

/** Sign in with either the email or the username. */
export async function findUserByLogin(login: string) {
  const { sql, ready } = db();
  await ready;
  const rows = await sql<(UserRow & { password_hash: string })[]>`
    select ${sql.unsafe(USER_COLS)}, password_hash from app.users
    where email = ${login.toLowerCase()} or lower(username) = lower(${login}) limit 1`;
  const r = rows[0];
  return r ? { ...toUser(r), passwordHash: r.password_hash } : null;
}

/** Signs the account out everywhere: every session cookie issued before now stops working. */
export async function revokeSessions(userId: number): Promise<void> {
  const sql = await accountsSql();
  await sql`update app.users set sessions_valid_after = ${new Date()} where id = ${userId}`;
}

/** Sets a new password only if the stored one is still the one the reset link was made for (so a link works once). */
export async function replacePassword(userId: number, oldTag: (hash: string) => boolean, newHash: string): Promise<boolean> {
  const sql = await accountsSql();
  const rows = await sql<{ password_hash: string }[]>`select password_hash from app.users where id = ${userId} limit 1`;
  const cur = rows[0]?.password_hash;
  if (!cur || !oldTag(cur)) return false;
  const r = await sql`update app.users set password_hash = ${newHash}, sessions_valid_after = ${new Date()}, email_verified_at = coalesce(email_verified_at, now())
    where id = ${userId} and password_hash = ${cur}`;
  return r.count === 1;
}

// Every signed-in request reads its user. Requests for the same user that arrive while a read is running share that one read (a burst of
// 50 pages costs a handful of reads instead of a queue on the small connection pool); nothing is kept once it has answered, so a change is seen at once.
const userReads = new Map<number, Promise<User | null>>();

export async function findUserById(id: number): Promise<User | null> {
  const running = userReads.get(id);
  if (running) return running;
  const { sql, ready } = db();
  const p = (async () => {
    await ready;
    const rows = await sql<UserRow[]>`select ${sql.unsafe(USER_COLS)} from app.users where id = ${id}`;
    return rows[0] ? toUser(rows[0]) : null;
  })();
  userReads.set(id, p);
  const done = () => { if (userReads.get(id) === p) userReads.delete(id); };
  p.then(done, done);
  return p;
}

export async function touchLogin(id: number) {
  const { sql } = db();
  await sql`update app.users set last_login_at = now() where id = ${id}`;
}

/** Confirm the e-mail address, only if it is still the address the link was made for. */
export async function markEmailVerified(id: number, email: string): Promise<boolean> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql`
    update app.users set email_verified_at = coalesce(email_verified_at, now())
    where id = ${id} and email = ${email} returning id`;
  return rows.length > 0;
}

/** True when this account signed up with (or later redeemed) a 10BONDS promo code. */
export async function usedPromoCode(userId: number): Promise<boolean> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql`select 1 from app.trial_codes where redeemed_by = ${userId} limit 1`;
  return rows.length > 0;
}

export type TrialCode = { code: string; days: number; note: string | null; createdAt: string; redeemedBy: string | null; redeemedAt: string | null };

export async function createTrialCodes(createdBy: number, count: number, days: number, note: string | null, make: () => string): Promise<string[]> {
  const { sql, ready } = db();
  await ready;
  const codes = Array.from({ length: count }, make);
  await sql`insert into app.trial_codes ${sql(codes.map((code) => ({ code, days, note, created_by: createdBy })))}`;
  return codes;
}

export async function listTrialCodes(limit = 200): Promise<TrialCode[]> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql<{ code: string; days: number; note: string | null; created_at: Date; redeemed_at: Date | null; email: string | null }[]>`
    select c.code, c.days, c.note, c.created_at, c.redeemed_at, u.email
    from app.trial_codes c left join app.users u on u.id = c.redeemed_by
    order by c.created_at desc limit ${limit}`;
  return rows.map((r) => ({
    code: r.code,
    days: r.days,
    note: r.note,
    createdAt: new Date(r.created_at).toISOString(),
    redeemedBy: r.email,
    redeemedAt: r.redeemed_at ? new Date(r.redeemed_at).toISOString() : null,
  }));
}

/** Whether a code can still be used, checked before an account is created so a typo is caught first. */
export async function trialCodeStatus(code: string): Promise<"ok" | "unknown" | "used"> {
  const { sql, ready } = db();
  await ready;
  const c = await sql<{ redeemed_by: string | null }[]>`select redeemed_by from app.trial_codes where code = ${code}`;
  if (!c[0]) return "unknown";
  return c[0].redeemed_by === null ? "ok" : "used";
}

/** Use a code once: Premium is extended by its days from today, or from the end of a running trial. */
export async function redeemTrialCode(userId: number, code: string): Promise<{ premiumUntil: string } | "unknown" | "used"> {
  const { sql, ready } = db();
  await ready;
  return sql.begin(async (tx) => {
    const c = await tx<{ days: number; redeemed_by: string | null }[]>`
      select days, redeemed_by from app.trial_codes where code = ${code} for update`;
    if (!c[0]) return "unknown" as const;
    if (c[0].redeemed_by !== null) return "used" as const;
    await tx`update app.trial_codes set redeemed_by = ${userId}, redeemed_at = now() where code = ${code}`;
    const u = await tx<{ premium_until: Date }[]>`
      update app.users
      set premium_until = greatest(coalesce(premium_until, now()), now()) + make_interval(days => ${c[0].days})
      where id = ${userId} returning premium_until`;
    return { premiumUntil: new Date(u[0].premium_until).toISOString() };
  });
}

// The "free week of Premium for allowing statistics" offer was removed on 13 Dec 2026 (consent must be freely given).
// The stats_bonus_at / stats_bonus_visitor columns stay as historical records; nothing writes them any more.

// Visits from usage statistics (only visitors who allowed them; the owner's browsers left out). Time is measured the same way
// as "time on site" for accounts: the gap from each event to the visitor's next one, ignoring pauses over 30 minutes.
// The last page of a visit has no next event, so its time is not counted.
function visitEvents(sql: ReturnType<typeof db>["sql"], days: number) {
  return sql`
    select e.visitor_id, e.kind, e.path, e.at,
           lead(e.at) over (partition by e.visitor_id order by e.at) - e.at as stay
    from app.events e
    where e.at > now() - ${days} * interval '1 day'
      and e.visitor_id not in (
        select distinct x.visitor_id from app.events x join app.users u on u.id = x.user_id where lower(u.email) in ${sql(OWNER_EMAILS)})`;
}

/** Unique visitors and average minutes per visitor for each day (UTC), oldest first. */
export async function dailyVisits(days = 365): Promise<{ day: string; visitors: number; minutes: number }[]> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql<{ d: string; visitors: string; secs: string }[]>`
    with ev as (${visitEvents(sql, days)})
    select (at at time zone 'UTC')::date::text as d, count(distinct visitor_id) as visitors,
           coalesce(sum(extract(epoch from stay)) filter (where stay < interval '30 minutes'), 0) as secs
    from ev group by 1 order by 1`;
  return rows.map((r) => ({ day: r.d, visitors: Number(r.visitors), minutes: Number(r.visitors) ? Number(r.secs) / 60 / Number(r.visitors) : 0 }));
}

/** Per page over the last `days`: unique visitors, views and average minutes per visitor on that page. */
export async function pageVisits(days = 30): Promise<{ path: string; visitors: number; views: number; minutes: number }[]> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql<{ path: string; visitors: string; views: string; secs: string }[]>`
    with ev as (${visitEvents(sql, days + 1)}), views as (
      -- time on a page: until the visitor's next page view (clicks on the page in between do not end it)
      select visitor_id, path, at, lead(at) over (partition by visitor_id order by at) - at as stay from ev where kind = 'page_view'
    )
    select path, count(distinct visitor_id) as visitors, count(*) as views,
           coalesce(sum(extract(epoch from stay)) filter (where stay < interval '30 minutes'), 0) as secs
    from views where path is not null and at > now() - ${days} * interval '1 day'
    group by path order by visitors desc, views desc limit 100`;
  return rows.map((r) => ({ path: r.path, visitors: Number(r.visitors), views: Number(r.views), minutes: Number(r.visitors) ? Number(r.secs) / 60 / Number(r.visitors) : 0 }));
}

/** Counts for the admin page. */
export async function adminStats() {
  const { sql, ready } = db();
  await ready;
  const [u] = await sql<{ users: string; verified: string; trial: string; week: string }[]>`
    select count(*) users, count(email_verified_at) verified,
           count(*) filter (where premium_until > now()) trial,
           count(*) filter (where created_at > now() - interval '7 days') week
    from app.users where lower(email) not in ${sql(OWNER_EMAILS)}`;
  // Any browser the owner ever used while signed in is left out, signed-out visits from it included.
  const notOwner = sql`visitor_id not in (
    select distinct e.visitor_id from app.events e join app.users u on u.id = e.user_id where lower(u.email) in ${sql(OWNER_EMAILS)})`;
  const events = await sql<{ kind: string; n: string }[]>`
    select kind, count(*) n from app.events where at > now() - interval '30 days' and ${notOwner} group by kind order by n desc`;
  const pages = await sql<{ path: string; n: string }[]>`
    select path, count(*) n from app.events where kind = 'page_view' and at > now() - interval '30 days' and path is not null and ${notOwner}
    group by path order by n desc limit 10`;
  return {
    users: Number(u.users),
    verified: Number(u.verified),
    onTrial: Number(u.trial),
    newThisWeek: Number(u.week),
    events30d: events.map((e) => ({ kind: e.kind, n: Number(e.n) })),
    topPages30d: pages.map((p) => ({ path: p.path, n: Number(p.n) })),
  };
}

export type AdminUserRow = {
  id: number; email: string; username: string | null; plan: string; premiumUntil: string | null; promoCode: string | null;
  createdAt: string; emailConfirmed: boolean; lastLoginAt: string | null; lastSeenAt: string | null;
  /** From usage statistics, so only for people who allowed them; null when nothing was recorded. */
  secondsOnSite: number | null; searches: number | null; isAdmin: boolean;
  /** Where the first recorded visit came from (another site's host, or "direct"); null without usage statistics. */
  cameFrom: string | null;
  /** Two-letter country, with "~" in front when only estimated from the browser timezone; null when unknown. */
  country: string | null;
};

// The site's own hosts: moving between its pages is not where a visitor came from.
const OWN_HOST = "(^|\\.)10bonds\\.(com|fly\\.dev)$";

/** Every account for the admin page. Time on site and searches come only from consented usage statistics. */
export async function listUsersForAdmin(): Promise<AdminUserRow[]> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql<{
    id: string; email: string; username: string | null; plan: string; premium_until: Date | null; promo: string | null; created_at: Date;
    email_verified_at: Date | null; last_login_at: Date | null; last_seen: Date | null; secs: string | null; searches: string | null; has_stats: boolean; came_from: string | null;
  }[]>`
    with owner as (
      -- a browser counts for an account once that account was signed in on it
      select visitor_id, min(user_id) user_id from app.events where user_id is not null group by visitor_id
    ), ev as (
      select o.user_id, e.visitor_id, e.kind, e.at, e.at - lag(e.at) over (partition by e.visitor_id order by e.at) gap
      from app.events e join owner o on o.visitor_id = e.visitor_id
    ), per as (
      -- time on site: gaps between a visitor's events, ignoring pauses over 30 minutes (a new visit)
      select user_id, max(at) last_seen,
             coalesce(sum(extract(epoch from gap)) filter (where gap < interval '30 minutes'), 0) secs,
             count(*) filter (where kind = 'search') searches
      from ev group by user_id
    ), src as (
      -- the first page view from outside the site, per account
      select distinct on (o.user_id) o.user_id, e.detail->>'referrer' host
      from app.events e join owner o on o.visitor_id = e.visitor_id
      where e.kind = 'page_view' and coalesce(e.detail->>'referrer', '') <> '' and e.detail->>'referrer' !~* ${OWN_HOST}
      order by o.user_id, e.at
    )
    select u.id, u.email, u.username, u.plan, u.premium_until, u.created_at, u.email_verified_at, u.last_login_at,
           (select string_agg(c.code, ', ' order by c.redeemed_at) from app.trial_codes c where c.redeemed_by = u.id) promo,
           p.last_seen, p.secs, p.searches, p.user_id is not null has_stats, src.host came_from
    from app.users u left join per p on p.user_id = u.id left join src on src.user_id = u.id
    order by u.created_at desc`;
  const ctry = new Map((await sql<{ id: string; country: string | null; country_source: string | null }[]>`select id, country, country_source from app.users where country is not null`).map((c) => [Number(c.id), `${c.country_source === "estimated" ? "~" : ""}${c.country}`]));
  return rows.map((r) => {
    const last = [r.last_login_at, r.last_seen].filter((x): x is Date => x !== null).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    return {
      id: Number(r.id),
      email: r.email,
      username: r.username,
      plan: r.plan,
      premiumUntil: r.premium_until && r.premium_until.getTime() > Date.now() ? r.premium_until.toISOString() : null,
      promoCode: r.promo,
      createdAt: r.created_at.toISOString(),
      emailConfirmed: r.email_verified_at !== null,
      lastLoginAt: r.last_login_at?.toISOString() ?? null,
      lastSeenAt: last?.toISOString() ?? null,
      secondsOnSite: r.has_stats ? Math.round(Number(r.secs)) : null,
      searches: r.has_stats ? Number(r.searches) : null,
      isAdmin: ADMIN_EMAILS.includes(r.email.trim().toLowerCase()),
      cameFrom: r.has_stats ? (r.came_from ?? "direct") : null,
      country: ctry.get(Number(r.id)) ?? null,
    };
  });
}

export async function recordEvents(rows: { visitorId: string; userId: number | null; kind: string; path: string | null; detail: unknown }[], geo?: { country: string | null; source: string | null }, at: Date = new Date()) {
  if (rows.length === 0) return;
  const { sql, ready } = db();
  await ready;
  await touchVisitor(rows, geo, at);
  await sql`insert into app.events ${sql(
    rows.map((r) => ({ visitor_id: r.visitorId, user_id: r.userId, at, kind: r.kind, path: r.path, detail: r.detail === null ? null : sql.json(r.detail as never) })),
  )}`;
}

/** Events from public requests wait in memory and are written in the next 2-hour window (lib/idleWindow.ts); nothing is dropped. */
// Each batch keeps the time it arrived, so the statistics show when the visit happened, not when the window wrote it.
type EventRow = Parameters<typeof recordEvents>[0];
const eventBuffer = makeBuffer<{ rows: EventRow; geo?: { country: string | null; source: string | null }; at: Date }>((b) => recordEvents(b.rows, b.geo, b.at));
export const queueEvents = (rows: EventRow, geo?: { country: string | null; source: string | null }): void => { if (rows.length) eventBuffer.push({ rows, geo, at: new Date() }); };

/** Records that someone ticked an agreement, with the exact wording shown. */
export async function recordConsent(c: { userId: number | null; visitorId: string | null; kind: string; version: string; lang: string; text: string }) {
  const { sql, ready } = db();
  await ready;
  await sql`insert into app.consents (user_id, visitor_id, kind, version, lang, text_shown) values (${c.userId}, ${c.visitorId}, ${c.kind}, ${c.version}, ${c.lang}, ${c.text})`;
}

export async function hasConsent(userId: number, kind: string, version: string): Promise<boolean> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql`select 1 from app.consents where user_id = ${userId} and kind = ${kind} and version = ${version} limit 1`;
  return rows.length > 0;
}

/** Where the accounts database stands, as stage + Postgres error code only (no message, no secret). */
export async function accountsHealth(): Promise<{ configured: boolean; stage: "ok" | "url" | "connect" | "tables"; code: string | null; shape?: Record<string, boolean | number> }> {
  if (!accountsConfigured()) return { configured: false, stage: "connect", code: null };
  let sql: ReturnType<typeof postgres>;
  try {
    sql = db().sql;
  } catch (e) {
    return { configured: true, stage: "url", code: errCode(e), shape: urlShape(process.env.ACCOUNTS_DATABASE_URL ?? "") };
  }
  try {
    await sql`select 1`;
  } catch (e) {
    return { configured: true, stage: "connect", code: errCode(e) };
  }
  try {
    await db().ready;
    await sql`select count(*) from app.users`;
    return { configured: true, stage: "ok", code: null };
  } catch (e) {
    return { configured: true, stage: "tables", code: errCode(e) };
  }
}

function errCode(e: unknown): string {
  const c = (e as { code?: unknown }).code;
  return typeof c === "string" ? c.slice(0, 40) : "unknown";
}

/** Features of a login link that could not be read, never its content (no host, user or password). */
function urlShape(raw: string): Record<string, boolean | number> {
  return {
    length: raw.length,
    lines: raw.split(/\r?\n/).length,
    postgresScheme: /postgres(ql)?:\/\//.test(raw),
    psqlWord: /\bpsql\b/.test(raw),
    pgHostWord: /PGHOST|PGUSER|PGPASSWORD/.test(raw),
    atSign: raw.includes("@"),
    neonHost: raw.includes("neon.tech"),
    spaces: /\s/.test(raw.trim()),
    quotes: /['"]/.test(raw),
    angleOrBrackets: /[<>\[\]{}]/.test(raw),
  };
}

/** The accounts connection, tables ready, for modules that keep their own tables in schema "app". */
/** Runs the table setup once more on the open connection (schema check: setup must be repeatable). */
export async function setupAgainForTest() {
  await setupLocked(db().sql);
}

export async function accountsSql() {
  const { sql, ready } = db();
  await ready;
  return sql;
}

const settingsCache = makeSettingsCache(async (key) => {
  const { sql, ready } = db();
  await ready;
  const r = await sql<{ value: string }[]>`select value from app.settings where key = ${key}`;
  return r[0]?.value ?? null;
});
onWindowRefresh(() => settingsCache.refreshAll());
export const getSetting = (key: string): Promise<string | null> => settingsCache.get(key);
/** Tells this server's cache that a setting was written or deleted by code that does not use setSetting. */
export const rememberSetting = (key: string, value: string | null): void => settingsCache.put(key, value);
/** Always from the database: for switches that decide whether an email is sent, where a 10-minute-old answer from another machine could send after it was turned off. */
export async function getSettingFresh(key: string): Promise<string | null> {
  const { sql, ready } = db();
  await ready;
  const r = await sql<{ value: string }[]>`select value from app.settings where key = ${key}`;
  return r[0]?.value ?? null;
}

export async function setSetting(key: string, value: string) {
  const { sql, ready } = db();
  await ready;
  await sql`insert into app.settings (key, value) values (${key}, ${value})
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
  settingsCache.put(key, value);
}

export async function setStripeCustomer(userId: number, customerId: string) {
  const { sql, ready } = db();
  await ready;
  await sql`update app.users set stripe_customer_id = ${customerId} where id = ${userId} and stripe_customer_id is null`;
}

/** The customer id stored for this account right now (a fresh read, never a copy read earlier in the request). */
export async function storedStripeCustomer(userId: number): Promise<string | null> {
  const { sql, ready } = db();
  await ready;
  const [r] = await sql<{ stripe_customer_id: string | null }[]>`select stripe_customer_id from app.users where id = ${userId}`;
  return r?.stripe_customer_id ?? null;
}

/** Stores the customer only if none is stored yet, and returns the one that won (ours, or the one another request or machine stored first). */
export async function claimStripeCustomer(userId: number, customerId: string): Promise<string> {
  const { sql, ready } = db();
  await ready;
  const [won] = await sql<{ stripe_customer_id: string }[]>`update app.users set stripe_customer_id = ${customerId} where id = ${userId} and stripe_customer_id is null returning stripe_customer_id`;
  if (won) return won.stripe_customer_id;
  return (await storedStripeCustomer(userId)) ?? customerId;
}

/** Apply a Stripe subscription to the account it belongs to. Returns the user id, or null when none matches. */
export async function applySubscription(s: {
  customerId: string; userId: number | null; subscriptionId: string; status: string; plan: StoredPlan; interval?: string | null; renewsAt: Date | null; cancelAtEnd: boolean;
}): Promise<number | null> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql<{ id: string }[]>`
    update app.users set
      stripe_customer_id = ${s.customerId},
      stripe_subscription_id = ${s.subscriptionId},
      subscription_status = ${s.status},
      subscription_renews_at = ${s.renewsAt},
      subscription_cancel_at_end = ${s.cancelAtEnd},
      subscription_interval = ${s.interval ?? null},
      plan = ${s.plan},
      first_paid_at = case when ${s.plan} <> 'free' then coalesce(first_paid_at, now()) else first_paid_at end
    where (stripe_customer_id = ${s.customerId} or (${s.userId}::bigint is not null and id = ${s.userId}::bigint and stripe_customer_id is null))
      -- an old subscription ending must not cancel a newer one that is live (events can arrive out of order)
      and (${s.plan} <> 'free' or stripe_subscription_id is null or stripe_subscription_id = ${s.subscriptionId})
    returning id`;
  return rows[0] ? Number(rows[0].id) : null;
}

export type RefreshRequest = { id: number; requestedAt: string; requestedBy: string | null; status: string; pickedUpAt: string | null; finishedAt: string | null; note: string | null };
const toReq = (r: Record<string, unknown>): RefreshRequest => ({
  id: Number(r.id),
  requestedAt: new Date(r.requested_at as string).toISOString(),
  requestedBy: (r.requested_by as string) ?? null,
  status: r.status as string,
  pickedUpAt: r.picked_up_at ? new Date(r.picked_up_at as string).toISOString() : null,
  finishedAt: r.finished_at ? new Date(r.finished_at as string).toISOString() : null,
  note: (r.note as string) ?? null,
});

/** Ends pending/running requests nobody picked up within 24 hours as 'failed' with a note. Returns how many were closed. */
export async function closeStaleRefreshRequests(sql: (s: TemplateStringsArray, ...v: unknown[]) => PromiseLike<unknown[]>): Promise<number> {
  const closed = await sql`update app.refresh_requests set status = 'failed', finished_at = now(), note = coalesce(note, 'closed automatically: not picked up within 24 hours') where status in ('pending','running') and requested_at < now() - interval '24 hours' returning id`;
  return closed.length;
}

export async function listRefreshRequests(limit = 5): Promise<RefreshRequest[]> {
  const sql = await accountsSql();
  // Also closed on every admin read (25 Dec 2026): row 1 stayed "pending" since 24 Oct 2026 because the close ran only when someone clicked "refresh".
  await closeStaleRefreshRequests(sql as never).catch(() => 0);
  const rows = await sql`select * from app.refresh_requests order by id desc limit ${limit}`;
  return rows.map(toReq);
}

/** One open request at a time: a second click while one is pending or running returns the open one. */
export async function requestRefresh(by: string): Promise<{ request: RefreshRequest; created: boolean }> {
  const sql = await accountsSql();
  // A request nobody picked up for a day is closed as failed (09 Dec 2026): the one from 24 Oct 2026 stayed "pending" for 46 days and, because only one request may be open, blocked every new click.
  await closeStaleRefreshRequests(sql as never);
  const [open] = await sql`select * from app.refresh_requests where status in ('pending','running') order by id desc limit 1`;
  if (open) return { request: toReq(open), created: false };
  const [row] = await sql`insert into app.refresh_requests (requested_by) values (${by}) returning *`;
  return { request: toReq(row), created: true };
}

/** Everything the site holds about one account (GDPR access and portability). */
export async function exportUserData(userId: number) {
  const { sql, ready } = db();
  await ready;
  const [user] = await sql`select id, email, username, plan, created_at, last_login_at, terms_version, terms_accepted_at, email_verified_at, premium_until,
    newsletter_opt_in, newsletter_consent_at, newsletter_consent_source, newsletter_unsubscribed_at,
    stripe_customer_id, subscription_status, subscription_interval, subscription_renews_at, subscription_cancel_at_end from app.users where id = ${userId}`;
  const searches = await sql`select kind, at from app.search_usage where user_id = ${userId} order by at`;
  const events = await sql`select at, kind, path, detail from app.events where user_id = ${userId} order by at`;
  const codes = await sql`select code, days, redeemed_at from app.trial_codes where redeemed_by = ${userId}`;
  const pro = await sql`select firm, role, country, regulator, licence, website, status, requested_at, decided_at from app.pro_access where user_id = ${userId}`.catch(() => []);
  return { exportedAt: new Date().toISOString(), account: user ?? null, searchCounts: searches, usageStats: events, codesUsed: codes, professionalAccess: pro };
}

/** Erase usage history (stats events and weekly search counts). The account itself stays. */
export async function eraseActivity(userId: number): Promise<{ events: number; searches: number }> {
  const { sql, ready } = db();
  await ready;
  return sql.begin(async (tx) => {
    const e = await tx`delete from app.events where user_id = ${userId}`;
    const q = await tx`delete from app.search_usage where user_id = ${userId}`;
    return { events: e.count, searches: q.count };
  });
}

/** Delete the account and every row about it. Usage stats, search counts and the professional request go with it;
 *  a used code stays used but no longer points at anyone. Invoices are kept by Stripe, not here. */
export async function deleteUser(userId: number): Promise<boolean> {
  const { sql, ready } = db();
  await ready;
  return sql.begin(async (tx) => {
    await tx`delete from app.events where user_id = ${userId}`;
    await tx`delete from app.search_usage where user_id = ${userId}`;
    await tx`update app.trial_codes set redeemed_by = null where redeemed_by = ${userId}`;
    await tx`update app.trial_codes set created_by = null where created_by = ${userId}`;
    const r = await tx`delete from app.users where id = ${userId}`;
    return r.count === 1;
  });
}

export async function subscriptionIdOf(userId: number): Promise<string | null> {
  const { sql, ready } = db();
  await ready;
  const r = await sql<{ s: string | null }[]>`select stripe_subscription_id s from app.users where id = ${userId}`;
  return r[0]?.s ?? null;
}

// Created on first use, not in setup(): keeps this table off the path every account request waits for.
let discountReady: Promise<void> | null = null;
export async function discountTable() {
  const { sql, ready } = db();
  await ready;
  discountReady ??= (async () => {
    await sql`
    create table if not exists app.discount_codes (
      code text primary key,
      user_id bigint references app.users(id) on delete cascade,
      percent_off numeric,
      amount_off_cents integer,
      months integer not null,
      stripe_coupon_id text,
      stripe_promo_id text,
      stripe_mode text,
      created_by bigint references app.users(id) on delete set null,
      created_at timestamptz not null default now(),
      used_at timestamptz
    )`;
    await sql`create index if not exists discount_codes_user_id_idx on app.discount_codes (user_id)`;
    await sql`create index if not exists discount_codes_created_by_idx on app.discount_codes (created_by)`;
  })().catch((e) => {
    discountReady = null;
    throw e;
  });
  await discountReady;
  return sql;
}

export type DiscountCode = { code: string; email: string | null; percentOff: number | null; amountOffCents: number | null; months: number; mode: string | null; createdAt: string; usedAt: string | null };

export async function saveDiscountCode(c: { code: string; userId: number | null; percentOff: number | null; amountOffCents: number | null; months: number; couponId: string; promoId: string; mode: string; createdBy: number }) {
  const sql = await discountTable();
  await sql`insert into app.discount_codes (code, user_id, percent_off, amount_off_cents, months, stripe_coupon_id, stripe_promo_id, stripe_mode, created_by)
    values (${c.code}, ${c.userId}, ${c.percentOff}, ${c.amountOffCents}, ${c.months}, ${c.couponId}, ${c.promoId}, ${c.mode}, ${c.createdBy})`;
}

export async function markDiscountUsed(code: string) {
  const sql = await discountTable();
  await sql`update app.discount_codes set used_at = now() where code = ${code} and used_at is null`;
}

export async function listDiscountCodes(limit = 200): Promise<(DiscountCode & { promoId: string | null })[]> {
  const sql = await discountTable();
  const rows = await sql<{ code: string; email: string | null; percent_off: string | null; amount_off_cents: number | null; months: number; stripe_mode: string | null; created_at: Date; used_at: Date | null; stripe_promo_id: string | null }[]>`
    select d.code, u.email, d.percent_off, d.amount_off_cents, d.months, d.stripe_mode, d.created_at, d.used_at, d.stripe_promo_id
    from app.discount_codes d left join app.users u on u.id = d.user_id order by d.created_at desc limit ${limit}`;
  return rows.map((r) => ({
    code: r.code, email: r.email, percentOff: r.percent_off === null ? null : Number(r.percent_off), amountOffCents: r.amount_off_cents, months: r.months,
    mode: r.stripe_mode, createdAt: r.created_at.toISOString(), usedAt: r.used_at ? r.used_at.toISOString() : null, promoId: r.stripe_promo_id,
  }));
}

/** Funnel numbers for the admin page: distinct visitors per step per day (consented statistics only), owner devices left out. */
export async function funnelDaily(days: number, kinds: readonly string[]) {
  const { sql, ready } = db();
  await ready;
  const n = Math.min(Math.max(Math.floor(days) || 30, 1), 90);
  const notOwner = sql`visitor_id not in (
    select distinct e.visitor_id from app.events e join app.users u on u.id = e.user_id where lower(u.email) in ${sql(OWNER_EMAILS)})`;
  const perDay = await sql<{ day: string; kind: string; n: string }[]>`
    select to_char(date_trunc('day', at), 'YYYY-MM-DD') as day, kind, count(distinct visitor_id) n
    from app.events where at > now() - make_interval(days => ${n}) and kind in ${sql(kinds as string[])} and ${notOwner}
    group by 1, 2 order by 1 desc`;
  const total = await sql<{ kind: string; n: string }[]>`
    select kind, count(distinct visitor_id) n from app.events
    where at > now() - make_interval(days => ${n}) and kind in ${sql(kinds as string[])} and ${notOwner} group by kind`;
  // Real subscriptions, from the accounts table (not from browser events), as a cross-check on the "paid" step.
  const [paying] = await sql<{ n: string }[]>`
    select count(*) n from app.users where subscription_status in ('active','trialing','past_due') and lower(email) not in ${sql(OWNER_EMAILS)}`;
  return {
    days: n,
    perDay: perDay.map((r) => ({ day: r.day, kind: r.kind, n: Number(r.n) })),
    visitors: Object.fromEntries(total.map((r) => [r.kind, Number(r.n)])) as Record<string, number>,
    payingNow: Number(paying.n),
  };
}


type Detail = Record<string, unknown> | null;
/** Creates or updates the visitor row (code, first/last seen, visit count, device, language, referrer, country). */
async function touchVisitor(rows: { visitorId: string; path: string | null; kind: string; detail: unknown }[], geo: { country: string | null; source: string | null } | undefined, at: Date) {
  const { sql } = db();
  const vid = rows[0].visitorId;
  const pv = rows.find((r) => r.kind === "page_view");
  const d = ((pv ?? rows[0]).detail ?? {}) as Detail;
  const str = (v: unknown, n: number) => (typeof v === "string" && v ? v.slice(0, n) : null);
  // Update first, insert only for a new visitor, so the numbers user001, user002, … have no gaps (an upsert would burn a number each time).
  const upd = await sql`
    update app.visitors set
      -- a new visit = the last event was over 30 minutes ago
      visits = visits + case when last_seen < ${at}::timestamptz - interval '30 minutes' then 1 else 0 end,
      last_seen = greatest(last_seen, ${at}::timestamptz),
      country = coalesce(country, ${geo?.country ?? null}),
      country_source = case when country is null then ${geo?.source ?? null} else country_source end,
      device = coalesce(${str(d?.device, 10)}, device),
      lang = coalesce(lang, ${str(d?.lang, 12)}),
      referrer = coalesce(referrer, ${str(d?.referrer, 100)})
    where visitor_id = ${vid}`;
  if (upd.count === 0)
    await sql`
      insert into app.visitors (visitor_id, country, country_source, device, lang, referrer, first_path)
      values (${vid}, ${geo?.country ?? null}, ${geo?.source ?? null}, ${str(d?.device, 10)}, ${str(d?.lang, 12)}, ${str(d?.referrer, 100)}, ${pv?.path ?? rows[0].path})
      on conflict (visitor_id) do nothing`;
}

/** Adds one to today's cookieless count for a page (no identifier stored). */
export async function countAnonymous(kind: "page_view" | "click", path: string, country: string) {
  const { sql, ready } = db();
  await ready;
  await sql`
    insert into app.daily_counts (day, kind, path, country, n) values (current_date, ${kind}, ${path}, ${country}, 1)
    on conflict (day, kind, path, country) do update set n = app.daily_counts.n + 1`;
}

/** Cookieless page counts wait in memory, added together per day, page and country, and are written in the next 2-hour window. */
const counts = new Map<string, { day: string; kind: "page_view" | "click"; path: string; country: string; n: number }>();
onWindowFlush(async () => {
  for (const [k, e] of [...counts]) {
    const n = e.n;
    const { sql, ready } = db();
    await ready;
    await sql`
      insert into app.daily_counts (day, kind, path, country, n) values (${e.day}::date, ${e.kind}, ${e.path}, ${e.country}, ${n})
      on conflict (day, kind, path, country) do update set n = app.daily_counts.n + ${n}`;
    // Only what was written is taken off, so a failure half way never counts twice and a visit that arrived meanwhile is kept.
    if (e.n === n) counts.delete(k); else e.n -= n;
  }
});
export const queueCount = (kind: "page_view" | "click", path: string, country: string): void => {
  const day = new Date().toISOString().slice(0, 10);
  const k = `${day}|${kind}|${path}|${country}`;
  const e = counts.get(k);
  if (e) e.n++; else counts.set(k, { day, kind, path, country, n: 1 });
};

export async function setUserCountry(userId: number, country: string | null, source: string | null) {
  if (!country) return;
  const { sql, ready } = db();
  await ready;
  await sql`update app.users set country = ${country}, country_source = ${source} where id = ${userId} and country is null`;
}

export type VisitorRow = {
  code: string; firstSeen: string; lastSeen: string; visits: number; country: string | null; countrySource: string | null; device: string | null; lang: string | null;
  referrer: string | null; pages: number; seconds: number; searches: number; stage: string;
};
export type VisitorPage = { path: string; views: number; seconds: number };

export const visitorCode = (n: number) => `user${String(n).padStart(3, "0")}`;

/** Visitors who allowed statistics, newest first, with pages, time and the furthest funnel step reached. No names or e-mails. */
export async function listVisitors(limit = 300): Promise<VisitorRow[]> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql<{
    code_no: string; first_seen: Date; last_seen: Date; visits: number; country: string | null; country_source: string | null; device: string | null; lang: string | null; referrer: string | null;
    pages: string; secs: string | null; searches: string; kinds: string[] | null;
  }[]>`
    with ev as (
      select visitor_id, kind, path, at, lead(at) over (partition by visitor_id order by at) - at as stay from app.events
    )
    select v.code_no, v.first_seen, v.last_seen, v.visits, v.country, v.country_source, v.device, v.lang, v.referrer,
      count(distinct ev.path) filter (where ev.kind = 'page_view') pages,
      -- time on site: gap to the next event, ignoring pauses over 30 minutes (those are separate visits)
      sum(extract(epoch from least(ev.stay, interval '30 minutes'))) filter (where ev.kind = 'page_view' and ev.stay is not null and ev.stay < interval '30 minutes') secs,
      count(*) filter (where ev.kind = 'search') searches,
      array_agg(distinct ev.kind) kinds
    from app.visitors v left join ev on ev.visitor_id = v.visitor_id
    where ${notOwnerVisitorOf(sql, "v.visitor_id")}
    group by v.code_no, v.first_seen, v.last_seen, v.visits, v.country, v.country_source, v.device, v.lang, v.referrer
    order by v.last_seen desc limit ${Math.min(limit, 1000)}`;
  const { FUNNEL } = await import("./trackRules");
  return rows.map((r) => {
    const kinds = new Set(r.kinds ?? []);
    const stage = [...FUNNEL].reverse().find((k) => kinds.has(k)) ?? "page_view";
    return {
      code: visitorCode(Number(r.code_no)), firstSeen: r.first_seen.toISOString(), lastSeen: r.last_seen.toISOString(), visits: r.visits, country: r.country, countrySource: r.country_source,
      device: r.device, lang: r.lang, referrer: r.referrer, pages: Number(r.pages), seconds: Math.round(Number(r.secs ?? 0)), searches: Number(r.searches), stage,
    };
  });
}

/** Pages one visitor looked at, with views and seconds spent on each. */
export async function visitorPages(codeNo: number): Promise<VisitorPage[]> {
  const { sql, ready } = db();
  await ready;
  const rows = await sql<{ path: string; views: string; secs: string | null }[]>`
    with ev as (
      select e.path, e.kind, e.at, lead(e.at) over (partition by e.visitor_id order by e.at) - e.at as stay
      from app.events e join app.visitors v on v.visitor_id = e.visitor_id where v.code_no = ${codeNo}
    )
    select path, count(*) views, sum(extract(epoch from stay)) filter (where stay < interval '30 minutes') secs
    from ev where kind = 'page_view' and path is not null group by path order by secs desc nulls last`;
  return rows.map((r) => ({ path: r.path, views: Number(r.views), seconds: Math.round(Number(r.secs ?? 0)) }));
}

/** Visitors by country: identified ones (statistics allowed) and anonymous daily page counts (statistics refused). */
export async function countryCounts(days: number) {
  const { sql, ready } = db();
  await ready;
  const n = Math.min(Math.max(Math.floor(days) || 30, 1), 90);
  const known = await sql<{ country: string | null; n: string }[]>`
    select coalesce(country, '??') country, count(*) n from app.visitors v where last_seen > now() - make_interval(days => ${n}) and ${notOwnerVisitorOf(sql, "v.visitor_id")} group by 1`;
  const anon = await sql<{ country: string; n: string }[]>`
    select country, sum(n) n from app.daily_counts where kind = 'page_view' and day > current_date - ${n}::int group by 1`;
  const users = await sql<{ country: string | null; n: string }[]>`
    select coalesce(country, '??') country, count(*) n from app.users where lower(email) not in ${sql(OWNER_EMAILS)} group by 1`;
  const m: Record<string, { visitors: number; anonymousPageViews: number; accounts: number }> = {};
  const row = (c: string) => (m[c] ??= { visitors: 0, anonymousPageViews: 0, accounts: 0 });
  for (const r of known) row(r.country ?? "??").visitors = Number(r.n);
  for (const r of anon) row(r.country).anonymousPageViews = Number(r.n);
  for (const r of users) row(r.country ?? "??").accounts = Number(r.n);
  return Object.entries(m).map(([country, v]) => ({ country, ...v })).sort((a, b) => b.visitors + b.accounts + b.anonymousPageViews - (a.visitors + a.accounts + a.anonymousPageViews));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function notOwnerVisitorOf(sql: any, col: string) {
  return sql`${sql.unsafe(col)} not in (
    select distinct x.visitor_id from app.events x join app.users u on u.id = x.user_id where lower(u.email) in ${sql(OWNER_EMAILS)})`;
}
