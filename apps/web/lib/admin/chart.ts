/** Round axis values from 0 up to at least `max`, for whole numbers. */
export function countTicks(max: number): number[] {
  const top = Math.max(4, max);
  const power = 10 ** Math.floor(Math.log10(top / 4));
  const step = [1, 2, 2.5, 5, 10]
    .map((m) => m * power)
    .find((s) => Number.isInteger(s) && s * 4 >= top)!;
  const count = Math.ceil(top / step);
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

/** A whole percentage, or null when there's nobody to count. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** "2026-11-30" -> "Nov 30" (the dates are UTC days). */
export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Whether to write the label at `index`: about `wanted`, and the last one. */
export function showLabel(index: number, total: number, wanted: number) {
  return (total - 1 - index) % Math.max(1, Math.ceil(total / wanted)) === 0;
}

/** Runs of consecutive points that have values, to draw as separate lines. */
export function lineRuns(
  values: (number | null)[],
): { index: number; value: number }[][] {
  const runs: { index: number; value: number }[][] = [];
  let previous = -2;
  values.forEach((value, index) => {
    if (value === null) return;
    if (index === previous + 1 && runs.length)
      runs.at(-1)!.push({ index, value });
    else runs.push([{ index, value }]);
    previous = index;
  });
  return runs;
}
