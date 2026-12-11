import { describe, expect, it, vi } from "vitest";
vi.mock("./accounts", () => ({ accountsSql: async () => { throw new Error("no database in this test"); } }));
vi.mock("./creditAnalysisDb", () => ({ loadCreditAnalysis: async () => null }));
vi.mock("./bonds", () => ({ allBondIsinsForResearch: async () => [] }));
import { kbValue } from "./creditResearchDb";

describe("shared-memory values written before 11 Dec 2026 (JSON text) are read as objects", () => {
  it("unwraps JSON text that holds an object or a list, and leaves everything else alone", () => {
    expect(kbValue('{"site":"a.example"}')).toEqual({ site: "a.example" });
    expect(kbValue('[1,2]')).toEqual([1, 2]);
    expect(kbValue({ site: "a.example" })).toEqual({ site: "a.example" });
    expect(kbValue("plain text")).toBe("plain text");
    expect(kbValue('"quoted"')).toBe('"quoted"');
    expect(kbValue("null")).toBe("null");
    expect(kbValue(null)).toBeNull();
  });
});
