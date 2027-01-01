import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STATIC_LASTMOD } from "./staticLastmod";

const hashOf = (files: string[]) => {
  const h = createHash("sha256");
  for (const f of files) h.update(readFileSync(path.resolve(__dirname, "../..", f), "utf8").replace(/\r\n/g, "\n"));
  return h.digest("hex").slice(0, 16);
};

describe("static page lastmod", () => {
  it.each(Object.entries(STATIC_LASTMOD))("%s: the date is moved whenever the page text changes", (page, e) => {
    expect(hashOf(e.files), `${page} changed: set its date in lib/seo/staticLastmod.ts to the day of the change and hash to ${hashOf(e.files)}`).toBe(e.hash);
  });
  it("only holds real, past calendar days", () => {
    for (const e of Object.values(STATIC_LASTMOD)) {
      expect(new Date(`${e.date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(e.date);
      expect(Date.parse(e.date)).toBeLessThanOrEqual(Date.now());
    }
  });
});
