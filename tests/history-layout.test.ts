import { describe, expect, it } from "vitest";
import {
  assignHistoryMasonryColumns,
  estimateHistoryCardHeight,
  historyAlbumColumnCount,
  historyMediaAspectRatio,
  historyMasonryColumnCount
} from "../src/renderer/pages/history/helpers.ts";

describe("history gallery layout calculations", () => {
  it("uses each requested desktop density and reduces columns in narrow containers", () => {
    for (const columns of [3, 4, 5, 6]) expect(historyMasonryColumnCount(1200, 10, columns)).toBe(columns);
    for (const columns of [4, 5, 6, 7, 8, 9, 10]) expect(historyAlbumColumnCount(1200, 8, columns)).toBe(columns);
    expect(historyMasonryColumnCount(400, 10, 6)).toBe(1);
    expect(historyAlbumColumnCount(400, 8, 10)).toBeLessThan(10);
  });
  it("assigns every card once using stable shortest-column tie breaking", () => {
    expect(assignHistoryMasonryColumns([100, 100, 100, 100], 2, 10)).toEqual([
      [0, 2],
      [1, 3]
    ]);
    expect(assignHistoryMasonryColumns([100, 240, 80], 1)).toEqual([[0, 1, 2]]);
    expect(assignHistoryMasonryColumns([100, 240, 80], 0)).toEqual([]);
  });

  it("keeps extreme aspect-ratio heights distributed across three columns", () => {
    const columns = assignHistoryMasonryColumns([1200, 80, 80, 1200, 80, 80], 3);
    expect(columns.flat().sort((left, right) => left - right)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(columns).toEqual([[0], [1, 3], [2, 4, 5]]);
  });

  it("preserves left-to-right order when column heights differ only within visual tolerance", () => {
    // 480p vs 720p/2304p 16:9 videos can differ by 1-3px; card 4 should still land in column 0.
    expect(assignHistoryMasonryColumns([220, 220, 218, 220, 220], 4, 10)).toEqual([
      [0, 4],
      [1],
      [2],
      [3]
    ]);
    // A genuinely taller portrait in column 0 still sends card 4 to the leftmost shorter column.
    expect(assignHistoryMasonryColumns([400, 220, 218, 220, 220], 4, 10)).toEqual([
      [0],
      [1, 4],
      [2],
      [3]
    ]);
  });

  it("handles a 500-card input without losing order or assignments", () => {
    const columns = assignHistoryMasonryColumns(
      Array.from({ length: 500 }, (_, index) => (index % 17) + 1),
      5
    );
    const assigned = columns.flat();
    expect(assigned).toHaveLength(500);
    expect(new Set(assigned).size).toBe(500);
    expect(assigned.every((index) => index >= 0 && index < 500)).toBe(true);
  });

  it("keeps album columns tied to container width rather than record count", () => {
    const wide = historyAlbumColumnCount(1200);
    const compact = historyAlbumColumnCount(528);

    expect(wide).toBe(5);
    expect(compact).toBe(2);
    expect(historyAlbumColumnCount(806)).toBe(4);
    expect(historyAlbumColumnCount(1200, 8)).toBe(wide);
    expect(historyAlbumColumnCount(1200, 32)).toBe(5);
  });

  it("keeps album cards inside the adaptive width range", () => {
    const width = 1200;
    const gap = 8;
    const columns = historyAlbumColumnCount(width, gap);
    const cardWidth = (width - gap * (columns - 1)) / columns;

    expect(cardWidth).toBeGreaterThanOrEqual(180);
    expect(cardWidth).toBeLessThanOrEqual(240);
    expect((width - gap * 2) / 3).toBeGreaterThan(240);
    expect(historyAlbumColumnCount(360)).toBe(1);
  });

  it("keeps the narrow album fallback readable", () => {
    expect(historyAlbumColumnCount(328)).toBe(1);
    expect(historyAlbumColumnCount(0)).toBe(0);
    expect(historyAlbumColumnCount(-1)).toBe(0);
  });

  it("retains width-based masonry breakpoints", () => {
    expect(historyMasonryColumnCount(448)).toBe(1);
    expect(historyMasonryColumnCount(712)).toBe(2);
    expect(historyMasonryColumnCount(852)).toBe(2);
  });

  it("estimates ratio-aware intrinsic card heights without DOM measurement", () => {
    expect(historyMediaAspectRatio("16 / 9")).toBeCloseTo(16 / 9);
    expect(historyMediaAspectRatio("invalid")).toBeCloseTo(16 / 9);
    expect(estimateHistoryCardHeight(400, 16 / 9, 70, "masonry")).toBeCloseTo(295);
    expect(estimateHistoryCardHeight(200, 4 / 3, 70, "album")).toBe(270);
  });
});
