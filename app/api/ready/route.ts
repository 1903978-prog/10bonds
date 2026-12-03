// Readiness check for Fly's blue-green release. Database-free: it used to render the home and plans pages once (which read the database) at every
// start. Now it only answers that the process is up (owner mandate 02 Dec 2026: no database activity at start, none outside the weekly run).
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ready: true }, { headers: { "Cache-Control": "no-store" } });
}
