import type { Readable } from "node:stream";
import { createInterface } from "node:readline";

import type { WikiPage } from "./cookbook.js";

/** Wikibooks' namespace number for "Cookbook:". */
const COOKBOOK = "102";

const unescape = (xml: string): string =>
  xml
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&");

/**
 * Cookbook pages of a MediaWiki XML dump (one tag per line outside <text>,
 * which is how Wikimedia writes them).
 */
export async function* readDump(source: Readable): AsyncGenerator<WikiPage> {
  let page: string[] | null = null;
  for await (const line of createInterface({
    input: source,
    crlfDelay: Infinity,
  })) {
    if (line.trim() === "<page>") page = [];
    else if (line.trim() === "</page>" && page) {
      const parsed = readPage(page.join("\n"));
      page = null;
      if (parsed) yield parsed;
    } else if (page) {
      page.push(line);
      // Skip the bodies of other namespaces' pages.
      const ns = /^\s*<ns>(\d+)<\/ns>/.exec(line)?.[1];
      if (ns !== undefined && ns !== COOKBOOK) page = null;
    }
  }
}

function readPage(xml: string): WikiPage | null {
  const revision = xml.indexOf("<revision>");
  if (revision < 0) return null;
  const head = xml.slice(0, revision);
  const body = xml.slice(revision);
  const title = /<title>([^<]*)<\/title>/.exec(head)?.[1];
  const pageId = Number(/<id>(\d+)<\/id>/.exec(head)?.[1]);
  const revisionId = Number(/<id>(\d+)<\/id>/.exec(body)?.[1]);
  const text = /<text\b[^>]*>([\s\S]*)<\/text>/.exec(body)?.[1];
  if (!title || !pageId || !revisionId || text === undefined) return null;
  return {
    pageId,
    revisionId,
    title: unescape(title).replace(/^Cookbook:/, ""),
    redirect: head.includes("<redirect "),
    text: unescape(text),
  };
}
