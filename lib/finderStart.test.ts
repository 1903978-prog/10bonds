import { describe, expect, it } from "vitest";
import { requestFinderList, startPosition, takeFinderListRequest, takeFinderStartChoice } from "./finderStart";
import { SLIDER_START } from "./sliderPortfolios";

describe("landing horizon and risk choice", () => {
  it("is handed to the finder once, with the list request", () => {
    requestFinderList({ duration: 10, risk: "high" });
    expect(takeFinderListRequest()).toBe(true);
    expect(takeFinderStartChoice()).toEqual({ duration: 10, risk: "high" });
    expect(takeFinderListRequest()).toBe(false);
    expect(takeFinderStartChoice()).toBeNull();
    requestFinderList();
    expect(takeFinderStartChoice()).toBeNull();
  });

  it("maps lower risk / balanced / higher return onto the Return & risk slider", () => {
    expect(startPosition("mid", 30)).toBe(SLIDER_START); // the finder's own default
    expect(startPosition("low", 30)).toBe(5);
    expect(startPosition("high", 30)).toBe(25);
    expect(startPosition("high", 12)).toBe(10);
    expect(startPosition("low", 1)).toBe(1);
    expect(startPosition("mid", 0)).toBe(1);
  });
});
