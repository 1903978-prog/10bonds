import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// The English "as of" line on the finder must use lib/formatDate (03 Nov 2026), not the browser's own short month ("3 Sept 2026").
describe("finder date line", () => {
  const src = readFileSync("components/Finder.tsx", "utf8");
  it("English goes through formatDateTime", () => {
    expect(src).toMatch(/lang === "en"\) return formatDateTime\(d, "Europe\/Rome"\)/);
  });
});
