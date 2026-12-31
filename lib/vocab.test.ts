import { describe, expect, it } from "vitest";
import { countryCode, countryLabel, currencyCode, gradeLabel, issuerId, issuerLabel, sectorLabel, seniorityLabel, variantGroups } from "./vocab";

describe("vocabulary helper", () => {
  it("tidies issuer names without touching mixed case", () => {
    expect(issuerLabel("  LA   POSTE ")).toBe("La Poste");
    expect(issuerLabel("Elis Sa")).toBe("Elis Sa");
    expect(issuerLabel("UPM-Kymmene OYJ")).toBe("UPM-Kymmene OYJ");
    expect(issuerLabel("")).toBeNull();
    expect(issuerLabel(null)).toBeNull();
  });
  it("gives the spellings seen in production one issuer id", () => {
    for (const pair of [["VINCI", "Vinci"], ["Elis SA", "Elis Sa"], ["CARMILA", "Carmila"], ["EBRD", "Ebrd"], ["LYB International Finance", "Lyb International Finance"]]) {
      expect(issuerId(pair[0])).toBe(issuerId(pair[1]));
    }
  });
  it("maps the feed's 'Government' to the sector list, and unknown to Unclassified", () => {
    expect(sectorLabel("Government")).toBe("Government & agencies");
    expect(sectorLabel("health care")).toBe("Health care");
    expect(sectorLabel("Financials")).toBe("Financials");
    expect(sectorLabel("Something odd")).toBe("Unclassified");
    expect(sectorLabel(null)).toBe("Unclassified");
  });
  it("normalises countries to ISO codes and English names", () => {
    expect(countryCode("UK")).toBe("GB");
    expect(countryCode("Turkiye")).toBe("TR");
    expect(countryCode("germany")).toBe("DE");
    expect(countryCode("de")).toBe("DE");
    expect(countryCode("FX")).toBeNull();
    expect(countryCode("XS")).toBeNull();
    expect(countryCode("Atlantis")).toBeNull();
    expect(countryLabel("IT")).toBe("Italy");
  });
  it("normalises currency, seniority and grade", () => {
    expect(currencyCode(" eur ")).toBe("EUR");
    expect(currencyCode("euro")).toBeNull();
    expect(seniorityLabel("Senior non-preferred")).toBe("Senior Non-Preferred");
    expect(seniorityLabel("Senior Non-Preferred")).toBe("Senior Non-Preferred");
    expect(seniorityLabel("mystery")).toBeNull();
    expect(gradeLabel("bbb+")).toBe("BBB+");
    expect(gradeLabel("NV")).toBeNull();
  });
  it("finds variants of one value", () => {
    const g = variantGroups(["Senior Non-Preferred", "Senior non-preferred", "Senior", "Senior"], (v) => seniorityLabel(v));
    expect(g).toEqual([{ key: "Senior Non-Preferred", variants: ["Senior Non-Preferred", "Senior non-preferred"], count: 2 }]);
  });
});
