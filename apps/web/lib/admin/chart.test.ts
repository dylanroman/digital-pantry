import { describe, expect, it } from "vitest";

import { countTicks, lineRuns, percent, shortDate, showLabel } from "./chart";

describe("countTicks", () => {
  it.each([
    [0, [0, 1, 2, 3, 4]],
    [1, [0, 1, 2, 3, 4]],
    [5, [0, 2, 4, 6]],
    [11, [0, 5, 10, 15]],
    [40, [0, 10, 20, 30, 40]],
    [41, [0, 20, 40, 60]],
    [100, [0, 25, 50, 75, 100]],
    [1234, [0, 500, 1000, 1500]],
  ])("%i", (max, ticks) => {
    expect(countTicks(max)).toEqual(ticks);
  });

  it("is always whole, increasing and tall enough", () => {
    for (let max = 0; max < 3000; max++) {
      const ticks = countTicks(max);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
      expect(ticks.every(Number.isInteger)).toBe(true);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });
});

describe("percent", () => {
  it("rounds, and is null without anyone to count", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 3)).toBe(0);
    expect(percent(0, 0)).toBeNull();
  });
});

it("shortDate doesn't shift the day", () => {
  expect(shortDate("2026-12-01")).toBe("Dec 1");
});

it("showLabel keeps the last one and thins the rest", () => {
  const shown = Array.from({ length: 14 }, (_, i) => i).filter((i) =>
    showLabel(i, 14, 7),
  );
  expect(shown).toEqual([1, 3, 5, 7, 9, 11, 13]);
  expect(showLabel(0, 1, 7)).toBe(true);
});

it("lineRuns breaks the line where there's no value", () => {
  expect(lineRuns([100, 50, null, null, 20, 10])).toEqual([
    [
      { index: 0, value: 100 },
      { index: 1, value: 50 },
    ],
    [
      { index: 4, value: 20 },
      { index: 5, value: 10 },
    ],
  ]);
  expect(lineRuns([null])).toEqual([]);
});
