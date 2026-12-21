import { describe, expect, it } from "vitest";
import { safeNext } from "./safeNext";

const O = "https://10bonds.com";
describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/pricing?plan=plus", O)).toBe("/pricing?plan=plus");
    expect(safeNext("/bonds/IT0005", O)).toBe("/bonds/IT0005");
  });
  it("refuses other sites and tricks", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/%09/evil.com".replace("%09", "\t"), "https://evil.com", "evil.com", "", null, undefined])
      expect(safeNext(bad as string, O)).toBeNull();
  });
});
