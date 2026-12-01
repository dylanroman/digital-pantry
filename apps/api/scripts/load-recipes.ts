/**
 * Loads recipes from the Wikibooks Cookbook (CC BY-SA 4.0).
 *
 *   pnpm recipes:load <enwikibooks-latest-pages-articles.xml.bz2>
 *
 * Download the file from https://dumps.wikimedia.org/enwikibooks/latest/
 * (about 204 MB). Needs `bunzip2`. Loading again updates the recipes.
 */
import "dotenv/config";

import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import type { Readable } from "node:stream";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client.js";
import type { WikiPage } from "../src/recipes/import/cookbook.js";
import { loadRecipes } from "../src/recipes/import/load.js";
import { readDump } from "../src/recipes/import/dump.js";

function open(path: string): Readable {
  if (!path.endsWith(".bz2")) return createReadStream(path);
  return spawn("bunzip2", ["-c", path], {
    stdio: ["ignore", "pipe", "inherit"],
  }).stdout;
}

async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path || !existsSync(path)) {
    throw new Error(
      "Usage: pnpm recipes:load <enwikibooks-latest-pages-articles.xml.bz2>",
    );
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const { host, pathname } = new URL(connectionString);
  console.log(`Database: ${pathname.slice(1)} on ${host}`);

  console.log("Reading the Cookbook (about a minute)...");
  const pages: WikiPage[] = [];
  for await (const page of readDump(open(path))) pages.push(page);
  if (pages.length < 1) throw new Error("No Cookbook pages in that file.");
  console.log(`${pages.length} pages. Loading...`);

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    const result = await loadRecipes(prisma, pages);
    console.log(
      `${result.recipes} recipes: ${result.published} published, ${result.held} held, ${result.unchanged} kept hidden or removed.`,
    );
    console.log(
      `${result.awaitingApproval} of the held ones only need an admin's approval (meat and fish).`,
    );
    for (const [code, count] of Object.entries(result.heldBy).sort(
      (a, b) => b[1] - a[1],
    )) {
      console.log(`  ${code}: ${count}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const missing = (error as { code?: unknown }).code === "P2021";
  console.error(
    missing
      ? "This database doesn't have the recipe tables yet. Run `pnpm db:migrate:deploy` on it first."
      : error instanceof Error
        ? error.message
        : error,
  );
  process.exitCode = 1;
});
