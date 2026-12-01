/** Reads Wikibooks Cookbook pages into recipes and an ingredient list. */

import { aliasKey, IngredientMatcher } from "../ingredient-names.js";
import {
  categories,
  cookbookLinks,
  pageName,
  plainText,
  sections,
  stripMarkup,
  templateNames,
  templateParams,
  type WikiLink,
} from "./wikitext.js";

export interface WikiPage {
  pageId: number;
  revisionId: number;
  /** Without the "Cookbook:" prefix. */
  title: string;
  redirect: boolean;
  text: string;
}

export type LineKind =
  | "INGREDIENT_HEADING"
  | "INGREDIENT"
  | "OPTIONAL_INGREDIENT"
  | "STEP_HEADING"
  | "STEP"
  | "WARNING";

export interface RecipeLine {
  kind: LineKind;
  text: string;
  /** Any one of these is enough ("jelly or jam"). Cookbook page names. */
  ingredients: string[];
}

export interface ParsedRecipe {
  pageId: number;
  revisionId: number;
  title: string;
  description: string;
  servings: string;
  time: string;
  lines: RecipeLine[];
  templates: Set<string>;
  categories: string[];
  /** The whole page in plain words, for the safety checks. */
  fullText: string;
}

export interface Cookbook {
  recipes: ParsedRecipe[];
  /** Ingredient name -> its aliases. */
  ingredients: Map<string, Set<string>>;
}

const UNIT_PAGES = /^(unit)$/;
const TECHNIQUE_PAGES = /^(technique)$/;
const EQUIPMENT = /equipment|cooking techniques|cookbook\/units|^units/;
const NOT_INGREDIENTS = new Set([
  "Knife Skills",
  "Each",
  "Pinch",
  "Dash",
  "Serving",
  "Garnish",
  "Room Temperature",
  "Glossary",
  "Table of Contents",
  "Recipes",
  "Ingredients",
  "Al dente",
  "Seasoning",
]);
/** Pages about the same thing. */
const SAME: Record<string, string> = {
  "Wheat Flour": "Flour",
  "All-purpose flour": "Flour",
  "Plain Flour": "Flour",
  "White Flour": "Flour",
  "Dehydrated Broth": "Broth and Stock",
  "Granulated Sugar": "Sugar",
  "White Sugar": "Sugar",
  "Caster Sugar": "Sugar",
  "Table Salt": "Salt",
  "Sea Salt": "Salt",
  "Kosher Salt": "Salt",
  "Black Pepper": "Pepper",
  Peppercorn: "Pepper",
  "Spring Onion": "Green Onion",
  Scallion: "Green Onion",
};

/** In nearly every kitchen, so recipes don't count them as missing. */
export const STAPLES = new Set([
  "Salt",
  "Water",
  "Pepper",
  "Oil and Fat",
  "Vegetable Oil",
  "Canola Oil",
  "Olive Oil",
  "Cooking Spray",
  "Ice",
]);

const RECIPE_TEMPLATE = /^recipe ?summary$/i;

export function readCookbook(pages: WikiPage[]): Cookbook {
  const byTitle = new Map(pages.map((page) => [pageName(page.title), page]));
  const resolve = (target: string): string => {
    let name = pageName(target);
    for (let i = 0; i < 4; i++) {
      const page = byTitle.get(name);
      if (!page?.redirect) break;
      const next = cookbookLinks(page.text)[0]?.target;
      if (!next) break;
      name = next;
    }
    return SAME[name] ?? name;
  };

  const kind = new Map<string, boolean>();
  const isIngredient = (name: string): boolean => {
    const known = kind.get(name);
    if (known !== undefined) return known;
    const page = byTitle.get(name);
    let result = false;
    if (page && !NOT_INGREDIENTS.has(name)) {
      const templates = [...templateNames(page.text)];
      const described = templates.includes("ingredient summary");
      result =
        described ||
        (!templates.some(
          (t) => UNIT_PAGES.test(t) || TECHNIQUE_PAGES.test(t),
        ) &&
          !categories(page.text).some((c) => EQUIPMENT.test(c)) &&
          (templates.some((t) =>
            /^(ingredient|vegetable|spice|fruit|herb|sweetener|cereal|nut|meat|cheese|seafood|pasta)$/.test(
              t,
            ),
          ) ||
            templates.some((t) => RECIPE_TEMPLATE.test(t))));
    }
    kind.set(name, result);
    return result;
  };

  const recipePages = pages.filter(
    (page) =>
      !page.redirect &&
      !page.title.includes("/") &&
      [...templateNames(page.text)].some((t) => RECIPE_TEMPLATE.test(t)),
  );

  // What ingredients are called: their page, redirects to it, and the words
  // recipes use for it at least three times.
  const ingredients = new Map<string, Set<string>>();
  const alias = (name: string, words: string) => {
    const key = aliasKey(words.replace(/\([^)]*\)/g, ""));
    if (key.length < 3) return;
    const set = ingredients.get(name) ?? new Set<string>();
    set.add(key);
    ingredients.set(name, set);
  };
  const uses = new Map<string, Map<string, number>>();
  for (const page of recipePages) {
    const body = ingredientSection(page.text);
    for (const link of cookbookLinks(body)) {
      const name = resolve(link.target);
      if (!isIngredient(name)) continue;
      alias(name, name);
      const key = aliasKey(link.words);
      const counts = uses.get(key) ?? new Map<string, number>();
      counts.set(name, (counts.get(name) ?? 0) + 1);
      uses.set(key, counts);
    }
  }
  const own = new Set([...ingredients].flatMap(([, keys]) => [...keys]));
  for (const page of pages) {
    if (!page.redirect || page.title.includes("/")) continue;
    const name = resolve(page.title);
    const key = aliasKey(page.title);
    if (ingredients.has(name) && !own.has(key)) alias(name, page.title);
  }
  const taken = new Map<string, string>();
  for (const [name, keys] of ingredients) {
    for (const key of keys) if (!taken.has(key)) taken.set(key, name);
  }
  for (const [key, counts] of uses) {
    if (key.length < 3 || taken.has(key)) continue;
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    const [name, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (count >= 3 && count / total >= 0.6 && key.split(" ").length <= 4) {
      alias(name, key);
      taken.set(key, name);
    }
  }
  // Each alias belongs to one ingredient.
  for (const [name, keys] of ingredients) {
    for (const key of [...keys]) if (taken.get(key) !== name) keys.delete(key);
    if (keys.size === 0) ingredients.delete(name);
  }

  const matcher = new IngredientMatcher(taken);
  const linked = (link: WikiLink): string | null => {
    const name = resolve(link.target);
    return isIngredient(name) && ingredients.has(name) ? name : null;
  };
  const recipes = recipePages.map((page) => readRecipe(page, linked, matcher));
  return { recipes, ingredients };
}

const ingredientHeading = /^ingredients?$/i;
const procedureHeading =
  /^(procedures?|instructions|directions|method|preparation)$/i;
const warningHeading = /^warnings?$/i;

function ingredientSection(text: string): string {
  return sections(text)
    .filter((section) => ingredientHeading.test(section.heading))
    .map((section) => section.body)
    .join("\n");
}

function readRecipe(
  page: WikiPage,
  linked: (link: WikiLink) => string | null,
  matcher: IngredientMatcher,
): ParsedRecipe {
  const params = templateParams(page.text, RECIPE_TEMPLATE);
  const parts = sections(page.text);
  const lines: RecipeLine[] = [];

  for (const section of parts) {
    if (ingredientHeading.test(section.heading)) {
      for (const item of listItems(section.body)) {
        if (item.heading) {
          lines.push({
            kind: "INGREDIENT_HEADING",
            text: item.text,
            ingredients: [],
          });
          continue;
        }
        const names = ingredientsOf(item.markup, item.text, linked, matcher);
        lines.push({
          kind: /\b(optional(ly)?|to garnish|for garnish|garnish|for serving|to serve)\b/i.test(
            item.text,
          )
            ? "OPTIONAL_INGREDIENT"
            : "INGREDIENT",
          text: item.text,
          ingredients: names,
        });
      }
    } else if (procedureHeading.test(section.heading)) {
      for (const item of listItems(section.body)) {
        lines.push({
          kind: item.heading ? "STEP_HEADING" : "STEP",
          text: item.text,
          ingredients: [],
        });
      }
    } else if (warningHeading.test(section.heading)) {
      for (const item of listItems(section.body)) {
        if (!item.heading) {
          lines.push({ kind: "WARNING", text: item.text, ingredients: [] });
        }
      }
    }
  }

  const intro = plainText(
    removeLeadingTemplates(parts[0]?.body ?? "")
      .split("\n")
      // "Cookbook | Recipes | Beans" navigation isn't an introduction.
      .filter((line) => !/^[^.]*\|[^.]*$/.test(plainText(line)))
      .join("\n"),
  );
  return {
    pageId: page.pageId,
    revisionId: page.revisionId,
    title: plainText(page.title),
    description: shorten(intro, 600),
    servings: plainText(params.servings ?? params.yield ?? ""),
    time: plainText(params.time ?? ""),
    lines,
    templates: templateNames(page.text),
    categories: categories(page.text),
    fullText: plainText(page.text.replace(/\{\{[^{}]*\}\}/g, " ")),
  };
}

/** Whole sentences, up to about `max` characters. */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = cut.lastIndexOf(". ");
  return end > max / 3 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

/** Boxes at the top of the page aren't its introduction. */
function removeLeadingTemplates(text: string): string {
  let out = text;
  for (let i = 0; i < 6; i++) {
    out = out.replace(/\{\{[^{}]*\}\}/g, "");
  }
  return out.replace(/\{\|[\s\S]*?\|\}/g, "");
}

interface Item {
  /** Bullets deep. */
  depth: number;
  heading: boolean;
  markup: string;
  text: string;
}

/** Bulleted or numbered lines, with sub-headings. */
function listItems(body: string): Item[] {
  const out: Item[] = [];
  const paragraphs: Item[] = [];
  for (const raw of stripMarkup(body).split("\n")) {
    const line = raw.trim();
    const heading =
      /^={3,}\s*(.*?)\s*={3,}$/.exec(line) ?? /^;\s*([^:]+):?$/.exec(line);
    if (heading) {
      const text = plainText(heading[1] ?? "");
      if (text) out.push({ depth: 0, heading: true, markup: line, text });
      continue;
    }
    const more = /^[*#]+:\s*(.*)$/.exec(line);
    const above = out.at(-1);
    if (more && above && !above.heading) {
      // "#: more about the step above".
      above.text = `${above.text} ${plainText(more[1] ?? "")}`.trim();
      continue;
    }
    const item = /^([*#]+):?\s*(.*)$/.exec(line);
    if (item) {
      const depth = item[1]?.length ?? 1;
      const markup = item[2] ?? "";
      const text = plainText(markup);
      // "* Base" above "** 2 cups flour", or a line that's all bold.
      const previous = out.at(-1);
      if (
        previous &&
        !previous.heading &&
        depth > previous.depth &&
        line.startsWith("*") &&
        previous.text.length <= 40 &&
        !/\d|[½¼¾⅓⅔⅛]/.test(previous.text)
      ) {
        previous.heading = true;
        previous.text = previous.text.replace(/:$/, "");
      }
      const bold = /^'''[^']+'''\s*:?$/.test(markup.trim());
      if (text) {
        out.push({
          depth,
          heading: bold && text.length <= 40,
          markup,
          text: bold ? text.replace(/:$/, "") : text,
        });
      }
      continue;
    }
    if (!line || /^(\{\||\|[-}+|]?|!|\[\[(file|image|category):)/i.test(line)) {
      continue;
    }
    const text = plainText(line);
    if (!text) continue;
    const previous = out.at(-1);
    // ": more about the line above".
    if (line.startsWith(":") && previous && !previous.heading) {
      previous.text = `${previous.text} ${text.replace(/^:+\s*/, "")}`;
    } else if (/^'''[^']+'''\s*:?$/.test(line)) {
      out.push({
        depth: 0,
        heading: true,
        markup: line,
        text: text.replace(/:$/, ""),
      });
    } else {
      paragraphs.push({ depth: 0, heading: false, markup: line, text });
    }
  }
  // A section written as paragraphs instead of a list.
  const listed = out.some((item) => !item.heading);
  const items = listed ? out : paragraphs;
  // A heading with nothing under it says nothing.
  return items.filter(
    (item, index) =>
      !item.heading || (items[index + 1] && !items[index + 1].heading),
  );
}

function ingredientsOf(
  markup: string,
  text: string,
  linked: (link: WikiLink) => string | null,
  matcher: IngredientMatcher,
): string[] {
  const names = cookbookLinks(markup)
    .map(linked)
    .filter((name): name is string => name !== null);
  if (names.length > 0) {
    // "jelly or jam": either will do. Otherwise the first is the ingredient
    // and the rest describe it ("egg whites, beaten with cream of tartar").
    return /\b(or|\/)\b/i.test(text) ? [...new Set(names)] : [names[0]];
  }
  // No link: read the words, without the amount and what's done to it.
  const words = text
    .replace(/\([^)]*\)/g, " ")
    .replace(/^[\s\d½¼¾⅓⅔⅛⅜⅝⅞/.,–-]+/, "")
    .replace(
      /^(cups?|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|liters?|cloves?|slices?|cans?|pinch(es)?|dash(es)?|pieces?|packages?|bunch(es)?|sticks?)\b\.?\s*(of\b)?/i,
      "",
    )
    .split(/\b(?:or|for|to taste|plus)\b/i)[0];
  return matcher.match(words).slice(0, 1);
}

/** How many recipes call for each ingredient. */
export function countUses(recipes: ParsedRecipe[]): Map<string, number> {
  const uses = new Map<string, number>();
  for (const recipe of recipes) {
    for (const name of new Set(recipe.lines.flatMap((l) => l.ingredients))) {
      uses.set(name, (uses.get(name) ?? 0) + 1);
    }
  }
  return uses;
}
