import { accountsSql } from "./accounts";

// Account-wide sign-in lock, kept in the database (columns login_fail_count and login_fail_window_start on app.users) so that a server
// restart does not clear it (Livio, 30 Dec 2026). Same numbers as before: 20 failed passwords inside 15 minutes lock the account.
// - Only accounts that exist are written. A made-up e-mail never creates a row, so strangers cannot grow the database; those keep
//   using the in-memory counter in lib/rateLimit.ts.
// - The window starts with the first failure and is not extended by later ones; nothing is counted while the account is locked,
//   so the lock ends 15 minutes after the window began.
// - A database error never locks anybody out (the check answers "not locked") and never breaks the sign-in page (the other
//   functions swallow the error and log it).
export const LOCK_MAX = 20;
export const LOCK_WINDOW_MINUTES = 15;
const WINDOW = `${LOCK_WINDOW_MINUTES} minutes`;

/** True when this account has had 20 failed passwords inside the current window. */
export async function isLocked(userId: number): Promise<boolean> {
  try {
    const sql = await accountsSql();
    const [r] = await sql<{ locked: boolean }[]>`
      select (login_fail_count >= ${LOCK_MAX} and login_fail_window_start > now() - ${WINDOW}::interval) as locked
      from app.users where id = ${userId}`;
    return r?.locked === true;
  } catch (e) {
    console.error("[loginLockout] check failed (not locking):", (e as Error).message);
    return false;
  }
}

/** One failed password on an existing account. Atomic: parallel wrong tries are all counted. Starts a new window when the old one is over. */
export async function recordFailure(userId: number): Promise<void> {
  try {
    const sql = await accountsSql();
    await sql`
      update app.users set
        login_fail_count = case when login_fail_window_start is null or login_fail_window_start <= now() - ${WINDOW}::interval then 1 else login_fail_count + 1 end,
        login_fail_window_start = case when login_fail_window_start is null or login_fail_window_start <= now() - ${WINDOW}::interval then now() else login_fail_window_start end
      where id = ${userId}`;
  } catch (e) {
    console.error("[loginLockout] could not record a failed password:", (e as Error).message);
  }
}

/** A correct password, or a password reset by e-mail link: the account is unlocked. Writes only when something is set. */
export async function clearFailures(userId: number): Promise<void> {
  try {
    const sql = await accountsSql();
    await sql`update app.users set login_fail_count = 0, login_fail_window_start = null where id = ${userId} and (login_fail_count <> 0 or login_fail_window_start is not null)`;
  } catch (e) {
    console.error("[loginLockout] could not clear failures:", (e as Error).message);
  }
}
