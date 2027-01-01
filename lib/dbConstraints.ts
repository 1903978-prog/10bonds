import type postgres from "postgres";

type Sql = ReturnType<typeof postgres>;

/**
 * Two value rules and one index proposed by docs/schema-review-31-dec-2026.md (items 4d and 4b), prepared but SWITCHED OFF
 * until the owner says yes to each one (docs/proposals/2027-01-01-db-constraints.md). With a flag at false this file sends
 * no statement for that item. To approve one: set its flag to true, run `npm run schema:update`, release.
 */
export const ENABLE_JOB_STATUS_CHECK: boolean = false;
export const ENABLE_SUBSCRIPTION_STATUS_CHECK: boolean = false;
export const ENABLE_BOND_PRICE_WEEKS_WEEK_INDEX: boolean = false;

/** Every value lib/creditResearchDb.ts writes to credit_research_jobs.status. */
export const JOB_STATUSES = ["queued", "processing", "done", "failed"] as const;
/** Written only by applySubscription (lib/accounts.ts): Stripe's subscription statuses, and "unknown" (lib/stripe.ts fallback). NULL stays allowed. */
export const SUBSCRIPTION_STATUSES = ["incomplete", "incomplete_expired", "trialing", "active", "past_due", "canceled", "unpaid", "paused", "unknown"] as const;

export type Check = { name: string; table: string; column: string; values: readonly string[] };
export const JOB_STATUS_CHECK: Check = { name: "credit_research_jobs_status_check", table: "credit_research_jobs", column: "status", values: JOB_STATUSES };
export const SUBSCRIPTION_STATUS_CHECK: Check = { name: "users_subscription_status_check", table: "users", column: "subscription_status", values: SUBSCRIPTION_STATUSES };
export const WEEK_INDEX = "bond_price_weeks_week_idx";

export type Flags = { jobStatus: boolean; subscriptionStatus: boolean; weekIndex: boolean };
const FLAGS: Flags = { jobStatus: ENABLE_JOB_STATUS_CHECK, subscriptionStatus: ENABLE_SUBSCRIPTION_STATUS_CHECK, weekIndex: ENABLE_BOND_PRICE_WEEKS_WEEK_INDEX };

/** Adds the rule as NOT VALID (new and changed rows are checked, old rows are not read). Safe to repeat; skips a missing table. */
async function addCheck(sql: Sql, c: Check): Promise<void> {
  const [r] = await sql`select to_regclass(${"app." + c.table}) as t,
    exists (select 1 from pg_constraint where conname = ${c.name} and connamespace = 'app'::regnamespace) as present`;
  if (!r?.t || r.present) return;
  const list = c.values.map((v) => `'${v}'`).join(", ");
  try {
    await sql.begin(async (tx) => {
      await tx.unsafe("set local lock_timeout = '5s'");
      await tx.unsafe(`alter table app.${c.table} add constraint ${c.name} check (${c.column} in (${list})) not valid`);
    });
  } catch (e) {
    const code = String((e as { code?: string }).code);
    if (code === "42710") return; // another process added it at the same moment
    if (code === "55P03") { console.error(`[db-constraints] ${c.name}: table busy, not added this time (next start retries)`); return; }
    throw e;
  }
}

/**
 * The separate second step, never run at start-up: checks the old rows. It fails (and changes nothing) if one breaks the rule.
 */
export async function validateCheck(sql: Sql, c: Check): Promise<void> {
  await sql.unsafe(`alter table app.${c.table} validate constraint ${c.name}`);
}

/**
 * CONCURRENTLY does not block reads or writes and must run outside a transaction. A failed build leaves an unusable
 * (invalid) index that "if not exists" would skip, so it is reported; undo it with the DROP statement and start again.
 */
async function addWeekIndex(sql: Sql): Promise<void> {
  const [r] = await sql`select to_regclass('app.bond_price_weeks') as t,
    (select i.indisvalid from pg_index i where i.indexrelid = to_regclass(${"app." + WEEK_INDEX})) as valid`;
  if (!r?.t || r.valid === true) return;
  if (r.valid === false) { console.error(`[db-constraints] ${WEEK_INDEX} is invalid or still being built`); return; }
  await sql.unsafe(`create index concurrently if not exists ${WEEK_INDEX} on app.bond_price_weeks (week)`);
}

/** Start-up step. Does nothing at all while every flag is false. A failure is logged and never stops start-up. */
export async function ensureConstraints(sql: Sql, flags: Flags = FLAGS): Promise<void> {
  const steps: [boolean, () => Promise<void>][] = [
    [flags.jobStatus, () => addCheck(sql, JOB_STATUS_CHECK)],
    [flags.subscriptionStatus, () => addCheck(sql, SUBSCRIPTION_STATUS_CHECK)],
    [flags.weekIndex, () => addWeekIndex(sql)],
  ];
  for (const [on, step] of steps) {
    if (!on) continue;
    await step().catch((e) => console.error("[db-constraints]", (e as Error).message.slice(0, 200)));
  }
}
