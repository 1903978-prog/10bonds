import { describe, expect, it } from "vitest";
import { trimHeatMap } from "./heatMapTrim";

describe("trimHeatMap", () => {
  it("drops rows and columns that are entirely or mostly empty", () => {
    const n = null;
    const map = {
      horizons: [1, 2, 3, 4],
      ytms: [3, 4, 5, 6],
      cells: [
        [0.1, 0.2, 0.3, 0.4],
        [n, 0.3, 0.4, 0.5],
        [n, n, 0.5, 0.6],
        [n, n, n, n],
      ],
    };
    const t = trimHeatMap(map);
    expect(t.ytms).toEqual([3, 4]);
    expect(t.horizons).toEqual([2, 3, 4]);
    expect(t.cells).toEqual([[0.2, 0.3, 0.4], [0.3, 0.4, 0.5]]);
  });
  it("leaves a full grid alone", () => {
    const map = { horizons: [1, 2], ytms: [3, 4], cells: [[0.1, 0.2], [0.3, 0.4]] };
    expect(trimHeatMap(map)).toEqual(map);
  });
});
