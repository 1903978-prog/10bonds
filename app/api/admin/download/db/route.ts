import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { canDownload } from "@/lib/adminDownload";
import { zipStream } from "@/lib/dbExport";
import { databaseFiles } from "@/lib/dbExportTables";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

let running = false; // one export at a time: each one reads the whole database

export async function GET() {
  if (!(await canDownload())) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (running) return NextResponse.json({ error: "A database download is already running. Try again when it has finished." }, { status: 429 });
  running = true;
  // A failure part-way breaks the download (the browser reports it failed), never a file that looks complete.
  const stream = Readable.from(zipStream(databaseFiles()), { objectMode: false });
  // A download that stalls must not block the next one for ever.
  const limit = setTimeout(() => stream.destroy(new Error("took longer than 20 minutes")), 20 * 60_000);
  limit.unref();
  stream.on("close", () => { clearTimeout(limit); running = false; });
  console.log("[db-download] started by the admin");
  stream.on("error", (e) => console.error("[db-download] failed:", e.message));
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${stamp}-10bonds-db.zip"`, "Cache-Control": "no-store" },
  });
}
