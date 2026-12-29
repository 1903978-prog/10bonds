import { describe, expect, it, vi } from "vitest";
import { inflateRawSync, crc32 } from "node:zlib";
import { csvCell, PRIVATE_COLUMN, PRIVATE_KEY, zipStream, type ExportFile } from "./dbExport";

async function read(files: ExportFile[]) {
  const parts: Buffer[] = [];
  for await (const b of zipStream((async function* () { yield* files; })())) parts.push(b);
  const zip = Buffer.concat(parts);
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  let at = zip.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const crc = zip.readUInt32LE(at + 16), packed = zip.readUInt32LE(at + 20), nameLen = zip.readUInt16LE(at + 28), local = zip.readUInt32LE(at + 42);
    const name = zip.subarray(at + 46, at + 46 + nameLen).toString();
    const start = local + 30 + zip.readUInt16LE(local + 26);
    const data = inflateRawSync(zip.subarray(start, start + packed));
    expect(crc32(data)).toBe(crc);
    out[name] = data.toString();
    at += 46 + nameLen;
  }
  return out;
}

describe("database download", () => {
  it("writes a zip that reads back exactly", async () => {
    const big = "x,y\r\n".repeat(100_000);
    const out = await read([
      { name: "a.csv", chunks: async function* () { yield "id\r\n"; yield "1\r\n"; } },
      { name: "b.csv", chunks: async function* () { yield big; } },
    ]);
    expect(out).toEqual({ "a.csv": "id\r\n1\r\n", "b.csv": big });
  });
  it("fails, not truncates quietly, when a table cannot be read", async () => {
    await expect(read([{ name: "a.csv", chunks: async function* () { yield "id\r\n"; throw new Error("boom"); } }])).rejects.toThrow("boom");
  });
  it("leaves sign-in secrets out and keeps ordinary columns", () => {
    for (const c of ["password_hash", "totp_secret", "totp_pending_secret", "totp_backup", "token_hash"]) expect(PRIVATE_COLUMN.test(c)).toBe(true);
    for (const c of ["email", "tokens_in", "tokens_out", "result_hash", "totp_enabled_at", "code"]) expect(PRIVATE_COLUMN.test(c)).toBe(false);
  });
  it("leaves secret settings out by their key", () => {
    for (const k of ["stripe_webhook_secret_live", "stripe_webhook_secret_test", "seo_linkedin_token"]) expect(PRIVATE_KEY.test(k)).toBe(true);
    for (const k of ["price_history_since", "best_bonds_caps", "seo_listing_done"]) expect(PRIVATE_KEY.test(k)).toBe(false);
  });
  it("keeps spreadsheet formulas as text and numbers as numbers", () => {
    expect([csvCell("=1+1"), csvCell("@x"), csvCell("-0.45"), csvCell(-3)]).toEqual(["'=1+1", "'@x", "-0.45", "-3"]);
  });
  it("quotes CSV cells", () => {
    expect([csvCell(null), csvCell(""), csvCell('a,"b"'), csvCell({ a: 1 })]).toEqual(["", '""', '"a,""b"""', '"{""a"":1}"']);
  });
});

const user = vi.hoisted(() => ({ value: null as null | { isAdmin: boolean; readOnly?: boolean } }));
vi.mock("./currentUser", () => ({ currentUser: async () => user.value }));

describe("who may download", () => {
  it("only the admin; not a visitor, a customer or the read-only test admin", async () => {
    const { canDownload } = await import("./adminDownload");
    for (const [u, ok] of [[null, false], [{ isAdmin: false }, false], [{ isAdmin: true, readOnly: true }, false], [{ isAdmin: true }, true]] as const) {
      user.value = u;
      expect(await canDownload()).toBe(ok);
    }
  });
});
