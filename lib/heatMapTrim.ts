import type { HeatMap } from "./heatMapGrid";

/**
 * A heat map without its emptiest edges (audit 19 Dec 2026: the phone picture on the home page showed whole rows and
 * columns of "n/a"). Repeatedly drops the row or column with the largest share of empty cells while that share is above
 * `maxEmpty`, so rows/columns that are entirely or mostly empty go and the rest of the grid is kept as it is.
 */
export function trimHeatMap(map: HeatMap, maxEmpty = 0.25): HeatMap {
  let rows = map.ytms.map((_, i) => i);
  let cols = map.horizons.map((_, i) => i);
  for (;;) {
    if (!rows.length || !cols.length) break;
    const share = (cells: (number | null)[]) => cells.filter((c) => c === null).length / cells.length;
    const rowShare = rows.map((r) => share(cols.map((c) => map.cells[r][c])));
    const colShare = cols.map((c) => share(rows.map((r) => map.cells[r][c])));
    const rMax = Math.max(...rowShare), cMax = Math.max(...colShare);
    if (Math.max(rMax, cMax) <= maxEmpty) break;
    if (rMax >= cMax) rows = rows.filter((_, i) => i !== rowShare.indexOf(rMax));
    else cols = cols.filter((_, i) => i !== colShare.indexOf(cMax));
  }
  return { horizons: cols.map((c) => map.horizons[c]), ytms: rows.map((r) => map.ytms[r]), cells: rows.map((r) => cols.map((c) => map.cells[r][c])) };
}
