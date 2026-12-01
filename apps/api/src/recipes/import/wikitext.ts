/** The little of MediaWiki's markup that Cookbook pages use. */

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  deg: "°",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  frac13: "⅓",
  frac23: "⅔",
  frac18: "⅛",
  frac38: "⅜",
  frac58: "⅝",
  frac78: "⅞",
  ndash: "–",
  mdash: "—",
  times: "×",
  minus: "−",
  thinsp: " ",
  eacute: "é",
};

/** Marks markup that couldn't be read, so the page can be held back. */
export const UNREADABLE = "￼";

/** {{convert|5|cm|in}} and the few other templates used inside lines. */
function inlineTemplate(body: string): string {
  const parts = body.split("|").map((part) => part.trim());
  const name = (parts[0] ?? "").toLowerCase();
  const args = parts.slice(1).filter((part) => !/^[a-z ]+=/i.test(part));
  switch (name) {
    case "convert":
    case "cvt": {
      // {{convert|3|to|4|cm}}: a range.
      if (/^(to|-|–|and|or)$/.test(args[1] ?? "")) {
        const join = /^[-–]$/.test(args[1] ?? "") ? "–" : ` ${args[1]} `;
        return `${args[0]}${join}${args[2]} ${unitName(args[3])}`;
      }
      return `${args[0] ?? ""} ${unitName(args[1])}`;
    }
    case "#invoke:temperature":
      return `${args[1] ?? args[0] ?? ""}${/^[CF]$/i.test(args[2] ?? "") ? ` °${(args[2] ?? "").toUpperCase()}` : ""}`;
    case "g":
    case "kg":
      return `${args[0] ?? ""} ${name}`;
    case "frac":
    case "fraction":
    case "sfrac":
      return args.length === 3
        ? `${args[0]} ${args[1]}/${args[2]}`
        : args.length === 2
          ? `${args[0]}/${args[1]}`
          : `1/${args[0]}`;
    case "lang":
      return args[1] ?? "";
    case "w":
    case "wikipedia":
      return args[1] ?? args[0] ?? "";
    case "cb":
      return args[1] ?? args[0] ?? "";
    case "!":
      return "|";
    case "efn":
    case "reflist":
    case "cite web":
    case "cite book":
    case "clarify":
    case "text default color":
      return "";
    default:
      return UNREADABLE;
  }
}

function unitName(unit: string | undefined): string {
  switch ((unit ?? "").toLowerCase()) {
    case "c":
    case "°c":
      return "°C";
    case "f":
    case "°f":
      return "°F";
    default:
      return unit ?? "";
  }
}

/** Removes comments, references and galleries, and fills in templates. */
export function stripMarkup(text: string): string {
  let out = text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref\b[^>]*\/>/gi, "")
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<gallery\b[\s\S]*?<\/gallery>/gi, "")
    .replace(/__[A-Z]+__/g, "");
  // Innermost templates first; a few rounds cover nesting.
  for (let i = 0; i < 5 && out.includes("{{"); i++) {
    out = out.replace(/\{\{([^{}]*)\}\}/g, (_all, body: string) =>
      inlineTemplate(body),
    );
  }
  return out;
}

/** Markup to plain text: links become their words. */
export function plainText(markup: string): string {
  return stripMarkup(markup)
    .replace(/\[\[\s*(?:file|image)\s*:(?:\[\[[^\]]*\]\]|[^\]])*\]\]/gi, "")
    .replace(/\[\[\s*category\s*:[^\]]*\]\]/gi, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, (_all, words: string) =>
      words.replace(/^:?(?:cookbook|w|wikipedia):/i, ""),
    )
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, "$1")
    .replace(/\[https?:\/\/\S+\]/g, "")
    .replace(/<\/(p|div|li)>/gi, " ")
    .replace(/'{2,}/g, "")
    .replace(/<\/?br\s*\/?>/gi, " ")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&#(\d+);/g, (_all, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&([a-z0-9]+);/gi, (all, name: string) => ENTITIES[name] ?? all)
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:)])/g, "$1")
    .trim();
}

export interface WikiLink {
  /** The Cookbook page, without its namespace or section. */
  target: string;
  words: string;
}

/** Links to other Cookbook pages. */
export function cookbookLinks(markup: string): WikiLink[] {
  return [
    ...markup.matchAll(
      /\[\[\s*:?cookbook\s*:\s*([^\]|]+)(?:\|([^\]]*))?\]\]/gi,
    ),
  ].map((match) => {
    const page = match[1] ?? "";
    return {
      target: pageName(page),
      words: plainText(match[2] ?? page.replace(/#.*/, "")),
    };
  });
}

/** "red_pepper flakes#Use" -> "Red pepper flakes", as MediaWiki does. */
export function pageName(name: string): string {
  const clean = name
    .replace(/#.*/, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export interface Section {
  heading: string;
  body: string;
}

/** Top-level (==) sections; the first has no heading. */
export function sections(text: string): Section[] {
  const out: Section[] = [{ heading: "", body: "" }];
  for (const line of text.split("\n")) {
    const heading = /^==([^=].*?)==\s*$/.exec(line.trim());
    if (heading) out.push({ heading: plainText(heading[1] ?? ""), body: "" });
    else out[out.length - 1].body += `${line}\n`;
  }
  return out;
}

/** Names of the templates a page uses, in lower case. */
export function templateNames(text: string): Set<string> {
  return new Set(
    [...text.matchAll(/\{\{\s*([^|{}\n]+?)\s*(?=[|}\n])/g)].map((match) =>
      (match[1] ?? "").toLowerCase().replace(/_/g, " "),
    ),
  );
}

export function categories(text: string): string[] {
  return [...text.matchAll(/\[\[\s*category\s*:\s*([^\]|]+)/gi)].map((match) =>
    (match[1] ?? "").replace(/_/g, " ").trim().toLowerCase(),
  );
}

/** The parameters of the page's first template with one of these names. */
export function templateParams(
  text: string,
  names: RegExp,
): Record<string, string> {
  const start = [...text.matchAll(/\{\{\s*([^|{}\n]+)/g)].find((match) =>
    names.test((match[1] ?? "").trim()),
  );
  if (start === undefined) return {};
  let depth = 0;
  let end = text.length;
  for (let i = start.index; i < text.length - 1; i++) {
    const two = text.slice(i, i + 2);
    if (two === "{{") {
      depth++;
      i++;
    } else if (two === "}}") {
      depth--;
      i++;
      if (depth === 0) {
        end = i - 1;
        break;
      }
    }
  }
  const params: Record<string, string> = {};
  // Split on pipes that aren't inside a link or another template.
  let level = 0;
  let part = "";
  const parts: string[] = [];
  for (const char of text.slice(start.index + 2, end)) {
    if (char === "[" || char === "{") level++;
    if (char === "]" || char === "}") level--;
    if (char === "|" && level === 0) {
      parts.push(part);
      part = "";
    } else part += char;
  }
  parts.push(part);
  for (const item of parts.slice(1)) {
    const at = item.indexOf("=");
    if (at > 0) {
      params[item.slice(0, at).trim().toLowerCase()] = item
        .slice(at + 1)
        .trim();
    }
  }
  return params;
}
