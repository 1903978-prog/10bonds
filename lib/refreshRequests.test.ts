import { describe, expect, it } from "vitest";
import { closeStaleRefreshRequests } from "./accounts";

describe("closeStaleRefreshRequests", () => {
  it("closes only open requests older than 24 hours, as failed with a note", async () => {
    let text = "";
    const fake = async (s: TemplateStringsArray) => { text = s.join("?"); return [{ id: 1 }]; };
    expect(await closeStaleRefreshRequests(fake)).toBe(1);
    expect(text).toContain("set status = 'failed'");
    expect(text).toContain("status in ('pending','running')");
    expect(text).toContain("interval '24 hours'");
    expect(text).toContain("closed automatically");
  });
  it("returns 0 when nothing is stale", async () => {
    expect(await closeStaleRefreshRequests(async () => [])).toBe(0);
  });
});
