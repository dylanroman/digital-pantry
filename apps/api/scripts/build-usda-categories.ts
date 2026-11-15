/**
 * Builds prisma/data/usda-branded-food-categories.json from USDA FoodData
 * Central's Branded Foods CSV download (https://fdc.nal.usda.gov/download-datasets).
 *
 *   unzip -p FoodData_Central_branded_food_csv_<date>.zip '* /branded_food.csv' \
 *     | pnpm exec tsx scripts/build-usda-categories.ts <dataset-name> [minFoods]
 *
 * Keeps categories used by at least `minFoods` foods (default 100) after
 * merging spelling variants with normalizeCategoryName().
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  categoryKey,
  normalizeCategoryName,
} from "../src/catalog/categories/category-name";

const dataset = process.argv[2] ?? "unknown";
const minFoods = Number(process.argv[3] ?? 100);

/** Minimal streaming RFC 4180 CSV parser (quoted fields may contain newlines). */
async function* csvRows(
  stream: NodeJS.ReadableStream,
): AsyncGenerator<string[]> {
  let field = "";
  let row: string[] = [];
  let quoted = false;
  let pendingQuote = false;
  for await (const chunk of stream) {
    for (const ch of chunk.toString()) {
      if (quoted) {
        if (pendingQuote) {
          pendingQuote = false;
          if (ch === '"') {
            field += '"';
            continue;
          }
          quoted = false;
        } else if (ch === '"') {
          pendingQuote = true;
          continue;
        } else {
          field += ch;
          continue;
        }
      }
      if (ch === '"') quoted = true;
      else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\n") {
        row.push(field.replace(/\r$/, ""));
        yield row;
        row = [];
        field = "";
      } else field += ch;
    }
  }
  if (field || row.length) yield [...row, field];
}

async function main() {
  let header: string[] | null = null;
  let column = -1;
  let total = 0;
  let uncategorized = 0;
  const counts = new Map<
    string,
    { names: Map<string, number>; foods: number }
  >();

  for await (const row of csvRows(process.stdin)) {
    if (!header) {
      header = row;
      column = header.indexOf("branded_food_category");
      if (column < 0) throw new Error("branded_food_category column not found");
      continue;
    }
    total++;
    const name = normalizeCategoryName(row[column]);
    if (!name) {
      uncategorized++;
      continue;
    }
    const key = categoryKey(name);
    const entry = counts.get(key) ?? { names: new Map(), foods: 0 };
    entry.foods++;
    entry.names.set(name, (entry.names.get(name) ?? 0) + 1);
    counts.set(key, entry);
  }

  const categories = [...counts.values()]
    .filter((c) => c.foods >= minFoods)
    .map((c) => ({
      // Most common spelling wins.
      name: [...c.names.entries()].sort((a, b) => b[1] - a[1])[0][0],
      foods: c.foods,
    }))
    .sort((a, b) =>
      a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
    );

  const categorized = [...counts.values()].reduce((sum, c) => sum + c.foods, 0);
  const covered = categories.reduce((sum, c) => sum + c.foods, 0);
  const output = {
    source:
      "USDA FoodData Central, Branded Foods CSV (branded_food.branded_food_category)",
    dataset,
    minFoods,
    totalFoods: total,
    uncategorizedFoods: uncategorized,
    coverage: Number((covered / categorized).toFixed(5)),
    categories,
  };
  const path = resolve(
    __dirname,
    "../prisma/data/usda-branded-food-categories.json",
  );
  writeFileSync(path, `${JSON.stringify(output, null, 2)}\n`);
  console.log(
    `${categories.length} categories (>= ${minFoods} foods) covering ${(output.coverage * 100).toFixed(2)}% of ${categorized} categorized foods -> ${path}`,
  );
}

void main();
