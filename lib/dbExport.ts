// The database as one zip of CSV files, written as it is read so the whole database is never held in memory.
import { createDeflateRaw, crc32 } from "node:zlib";
import { pipeline, Readable } from "node:stream";

/** Sign-in secrets are never put in the download: password hashes, two-step codes and access tokens. */
export const PRIVATE_COLUMN = /^(password_hash|totp_secret|totp_pending_secret|totp_backup|token_hash)$|secret|(^|_)token$/i;

export type ExportFile = { name: string; chunks: () => AsyncIterable<string> };

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : Buffer.isBuffer(v) ? v.toString("base64") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) || s === "" ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csvLine = (cells: unknown[]) => cells.map(csvCell).join(",") + "\r\n";

const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };

/** A standard zip (deflate, sizes after each file). No zip64: stops with an error rather than writing a broken file past 4 GB. */
export async function* zipStream(files: AsyncIterable<ExportFile>, now = new Date()): AsyncGenerator<Buffer> {
  const time = u16((now.getUTCHours() << 11) | (now.getUTCMinutes() << 5) | (now.getUTCSeconds() >> 1));
  const date = u16(((now.getUTCFullYear() - 1980) << 9) | ((now.getUTCMonth() + 1) << 5) | now.getUTCDate());
  const flags = u16(0x0808), method = u16(8);
  const central: Buffer[] = [];
  let offset = 0;
  const out = (b: Buffer) => { offset += b.length; if (offset > 0xffffffff) throw new Error("export is larger than 4 GB"); return b; };
  for await (const file of files) {
    const name = Buffer.from(file.name);
    const at = offset;
    yield out(Buffer.concat([u32(0x04034b50), u16(20), flags, method, time, date, u32(0), u32(0), u32(0), u16(name.length), u16(0), name]));
    let crc = 0, size = 0, packed = 0;
    const source = Readable.from((async function* () {
      for await (const text of file.chunks()) { const b = Buffer.from(text); crc = crc32(b, crc); size += b.length; yield b; }
    })(), { objectMode: false });
    const deflate = createDeflateRaw();
    pipeline(source, deflate, () => {}); // an error destroys `deflate`, so the loop below throws it
    for await (const c of deflate) { packed += (c as Buffer).length; yield out(c as Buffer); }
    yield out(Buffer.concat([u32(0x08074b50), u32(crc), u32(packed), u32(size)]));
    central.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), flags, method, time, date, u32(crc), u32(packed), u32(size), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(at), name]));
  }
  const start = offset;
  const dir = Buffer.concat(central);
  yield out(dir);
  yield out(Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(dir.length), u32(start), u16(0)]));
}
