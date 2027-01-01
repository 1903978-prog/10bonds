import { describe, expect, it } from "vitest";
import { htmlLang } from "./htmlLang";

describe("htmlLang", () => {
  it("takes the language from an /it, /fr or /de path, whatever the menu choice", () => {
    expect(htmlLang("/it")).toBe("it");
    expect(htmlLang("/fr/guides/x", "de")).toBe("fr");
    expect(htmlLang("/de/", "it")).toBe("de");
  });
  it("follows the menu choice on pages without a prefix, English otherwise", () => {
    expect(htmlLang("/pricing", "it")).toBe("it");
    expect(htmlLang("/", "en")).toBe("en");
    expect(htmlLang("/")).toBe("en");
    expect(htmlLang("/items", "xx")).toBe("en");
  });
});
