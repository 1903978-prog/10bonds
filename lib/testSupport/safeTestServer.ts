// Guard for lib/testSupport/isolateDb.ts, which CREATES and force-DROPS databases on the server named by TEST_ACCOUNTS_DATABASE_URL (or
// TEST_DB_SERVER_URL). It must never run against a real server (Neon). Allowed without question: this machine (localhost, 127.0.0.1, ::1) and the
// CI service-container host names (postgres, db). Anything else needs the explicit opt-in TEST_DB_ALLOW_REMOTE=1 (documented in docs/DATABASE.md).
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "postgres", "db"]);

export function assertSafeTestServer(rawUrl: string, env: Record<string, string | undefined> = process.env): void {
  let host = "";
  try { host = new URL(rawUrl).hostname.replace(/^\[|\]$/g, "").toLowerCase(); } catch { /* an unreadable address is refused below */ }
  if (host && LOCAL_HOSTS.has(host)) return;
  if (env.TEST_DB_ALLOW_REMOTE === "1") return;
  throw new Error(`Refusing to create and drop test databases on "${host || "an unreadable address"}": only localhost, 127.0.0.1, ::1, postgres or db are allowed. Set TEST_DB_ALLOW_REMOTE=1 only for a disposable server.`);
}
