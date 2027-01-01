/**
 * Retry after a lost or refused database connection (01 Jan 2027, 10B-W0101-11). Neon sleeps when idle and the pools close idle
 * connections after 20 s, so the first request after a quiet period can fail while the database wakes up.
 * Only connection errors are retried, at most twice. Retried: single read queries (SELECT, no writing or side-effect words), a
 * transaction whose BEGIN failed (its callback never ran), and work the caller states is repeatable (retryOnConnection).
 * A write sent on its own is never re-sent: it may already have been applied.
 */
export const RETRY_DELAYS_MS: readonly number[] = [300, 1200];

const CODES = new Set(["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "CONNECT_TIMEOUT", "CONNECTION_CLOSED", "57P01", "57P02", "57P03", "08000", "08001", "08003", "08004", "08006"]);
const MESSAGES = /terminating connection|endpoint is disabled|compute is starting/i;

/** True for a failure of the connection itself, never for an error in the SQL. Pure. */
export function isConnectionError(e: unknown): boolean {
  const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown };
  return (typeof code === "string" && CODES.has(code)) || (typeof message === "string" && MESSAGES.test(message));
}

const SIDE_EFFECTS = /\b(insert|update|delete|merge|truncate|alter|create|drop|grant|revoke|copy|call|nextval|setval|pg_notify|pg_(try_)?advisory\w*)\b/i;

/** The fixed SQL text of a query, including nested fragments (values are not SQL). */
function textOf(strings: readonly string[], args: readonly unknown[]): string {
  const nested = (a: unknown): string => {
    if (Array.isArray(a)) return a.map(nested).join(" ");
    const q = a as { strings?: unknown; args?: unknown } | null;
    return q && typeof q === "object" && Array.isArray(q.strings) ? textOf(q.strings as string[], Array.isArray(q.args) ? q.args : []) : "";
  };
  return `${strings.join(" ")} ${args.map(nested).join(" ")}`;
}

/** True when running the statement a second time cannot change anything. Anything unsure is false. Pure. */
export function isRead(strings: readonly string[], args: readonly unknown[] = []): boolean {
  const text = textOf(strings, args);
  return /^[\s(]*(select|with|show)\b/i.test(text) && !SIDE_EFFECTS.test(text);
}

/** Runs `run`, and again (at most twice, after a short wait) when it fails on the connection. `run` must be safe to repeat. */
export async function retryOnConnection<T>(run: (attempt: number) => PromiseLike<T>, source: string, delays = RETRY_DELAYS_MS, retryable: () => boolean = () => true): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run(attempt);
    } catch (e) {
      if (attempt >= delays.length || !isConnectionError(e) || !retryable()) throw e;
      const { code, message } = e as { code?: string; message?: string };
      console.warn(`[db-retry] ${source}: retry ${attempt + 1}/${delays.length} in ${delays[attempt]} ms after ${code ?? message?.slice(0, 80)}`);
      await new Promise((res) => setTimeout(res, delays[attempt]));
    }
  }
}

type Fn = (...a: unknown[]) => unknown;

/** A query that is repeated on a connection error, only when it is awaited (a fragment inside another query never runs). */
function retried(make: () => unknown, first: unknown, source: string, delays: readonly number[]): unknown {
  let result: Promise<unknown> | null = null;
  const run = () => (result ??= retryOnConnection((n) => (n === 0 ? first : make()) as PromiseLike<unknown>, source, delays));
  return new Proxy(first as object, {
    get(t, p) {
      if (p === "then") return (ok?: Fn, bad?: Fn) => run().then(ok, bad);
      if (p === "catch") return (bad?: Fn) => run().catch(bad);
      if (p === "finally") return (done?: () => void) => run().finally(done);
      const v = Reflect.get(t, p, t);
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
}

/** The client with retries on its read queries and on a transaction that could not start. Everything else passes straight through. */
export function retrying<T extends object>(sql: T, source: string, delays: readonly number[] = RETRY_DELAYS_MS): T {
  const query = (fn: Fn, thisArg: unknown, args: unknown[], strings: readonly string[], values: readonly unknown[]) => {
    const make = () => Reflect.apply(fn, thisArg, args);
    const q = make();
    return isRead(strings, values) ? retried(make, q, source, delays) : q;
  };
  return new Proxy(sql, {
    apply(target, thisArg, args) {
      const first = args[0] as { raw?: unknown } | undefined;
      if (!Array.isArray(first) || !first.raw) return Reflect.apply(target as Fn, thisArg, args);
      return query(target as Fn, thisArg, args, first as unknown as string[], args.slice(1));
    },
    get(target, p) {
      const v = Reflect.get(target, p, target);
      if (typeof v !== "function") return v;
      if (p === "unsafe") return (...args: unknown[]) => query(v as Fn, target, args, [String(args[0])], []);
      if (p === "begin") return (...args: unknown[]) => {
        const at = args.findIndex((a) => typeof a === "function");
        if (at < 0) return Reflect.apply(v as Fn, target, args);
        // Once the callback has started, a failure may come from COMMIT itself (outcome unknown): never run it again.
        let started = false;
        const fn = args[at] as Fn;
        const guarded = args.map((a, i) => (i === at ? (...tx: unknown[]) => { started = true; return fn(...tx); } : a));
        return retryOnConnection(() => Reflect.apply(v as Fn, target, guarded) as PromiseLike<unknown>, source, delays, () => !started);
      };
      return v;
    },
  }) as T;
}
