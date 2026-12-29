import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { canDownload } from "@/lib/adminDownload";
import { zipStream } from "@/lib/dbExport";
import { databaseFiles } from "@/lib/dbExportTables";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

let running = 0; // one export at a time (each reads the whole database): the number of the one running, 0 = none
let started = 0;

export async function GET() {
  if (!(await canDownload())) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (running) return NextResponse.json({ error: "A database download is already running. Try again when it has finished." }, { status: 429 });
  const mine = (running = ++started);
  const release = () => { if (running === mine) running = 0; }; // a late close never frees a newer download's turn
  // A failure part-way breaks the download (the browser reports it failed), never a file that looks complete.
  const stream = Readable.from(zipStream(databaseFiles()), { objectMode: false });
  // A download that stalls must not block the next one for ever.
  const limit = setTimeout(() => { release(); stream.destroy(new Error("took longer than 20 minutes")); }, 20 * 60_000);
  limit.unref();
  stream.on("close", () => { clearTimeout(limit); release(); });
  console.log("[db-download] started by the admin");
  stream.on("error", (e) => console.error("[db-download] failed:", e.message));
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${stamp}-10bonds-db.zip"`, "Cache-Control": "no-store" },
  });
}
