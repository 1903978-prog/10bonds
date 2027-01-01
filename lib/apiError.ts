/**
 * One JSON error envelope for API routes (observability, 01 Jan 2027): `{ error: "<short message>", requestId: "<id>" }`.
 * `error` is the same human sentence the routes already use (so existing clients keep working); `requestId` is new and lets support find the log line.
 * The real cause (a stack, SQL, a host name) goes to the log only, never into the answer. Use it in NEW or changed routes; old routes are not rewritten.
 */
import { log } from "./logger";

export type ApiErrorBody = { error: string; requestId: string };

/** A short id for one request. Taken from an incoming x-request-id only when it is a safe token. */
export function requestIdFrom(req?: Request): string {
  const given = req?.headers.get("x-request-id") ?? "";
  if (/^[A-Za-z0-9._-]{8,64}$/.test(given)) return given;
  return globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

/**
 * The error answer. `cause` (anything) is logged with the request id, never returned. Status defaults to 500.
 * 5xx log at error level, 4xx at warn.
 */
export function apiError(message: string, status = 500, opts: { req?: Request; cause?: unknown; headers?: HeadersInit; event?: string } = {}): Response {
  const requestId = requestIdFrom(opts.req);
  const where = opts.req ? { method: opts.req.method, path: new URL(opts.req.url).pathname } : {};
  log[status >= 500 ? "error" : "warn"](opts.event ?? "api_error", { requestId, status, message, ...where, cause: opts.cause });
  const headers = new Headers(opts.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("x-request-id", requestId);
  return Response.json({ error: message, requestId } satisfies ApiErrorBody, { status, headers });
}
