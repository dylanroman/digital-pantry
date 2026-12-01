/** Decides which recipes can be published without anyone reading them. */

import type { ParsedRecipe, RecipeLine } from "./cookbook.js";
import { strictChecks } from "./strict-checks.js";
import { UNREADABLE } from "./wikitext.js";

export type IssueCode =
  | "INCOMPLETE"
  | "UNREADABLE"
  | "FEW_INGREDIENTS"
  | "FEW_STEPS"
  | "TOO_LONG"
  | "UNKNOWN_INGREDIENTS"
  | "RARE_INGREDIENT"
  | "ODD_AMOUNT"
  | "IMPORTED_TEXT"
  | "DUPLICATE"
  | "PRESERVING"
  | "FERMENTING"
  | "CURING"
  | "RAW_ANIMAL"
  | "NOT_COOKED"
  | "LOW_TEMPERATURE"
  | "ALCOHOL_MAKING"
  | "LEFT_OUT"
  | "HAZARD"
  | "INFANT_OR_MEDICAL"
  | "MEAT_OR_FISH"
  | "NO_DONENESS"
  | "RAW_HANDLING"
  | "OFFAL_OR_GAME"
  | "DEEP_FRYING"
  | "ALCOHOL"
  | "HOMEMADE_DAIRY"
  | "BAD_TEMPERATURE"
  | "VAGUE_AMOUNTS"
  | "UNUSED_INGREDIENTS"
  | "UNSURE"
  | "COPIED"
  | "LANGUAGE";

export interface Issue {
  code: IssueCode;
  detail: string;
}

export interface Checked {
  issues: Issue[];
  /** Safe cooking temperatures that apply. */
  temperatures: Temperature[];
}

/** Raw meat and fish are only published once an admin has approved them. */
export const NEEDS_APPROVAL: IssueCode = "MEAT_OR_FISH";

export type Temperature =
  "POULTRY" | "GROUND_MEAT" | "WHOLE_MEAT" | "FISH" | "EGGS";

const POULTRY =
  /\b(chicken|turkey|duck|goose|poultry|quail|pheasant|hen|capon)s?\b/i;
const GROUND =
  /\b(ground|minced|mince) (of )?(beef|pork|lamb|veal|meat|turkey|chicken|venison|goat|mutton)|\b(beef|pork|lamb|veal|meat) mince|hamburger|meatball|meatloaf|sausages?\b/i;
const MEAT =
  /\b(beef|pork|lamb|veal|mutton|goat|venison|rabbit|steaks?|roast|cutlets?|chops|sirloin|bacon|ham|brisket|oxtail|ribs|meat|liver|kidneys?(?! ?beans?)|tripe|chorizo|salami|pancetta|prosciutto|bison|elk|deer|boar|alligator|kangaroo)\b/i;
const FISH =
  /\b(fish|salmon|tuna|cod|haddock|trout|tilapia|halibut|mackerel|sardines?|herring|bass|snapper|catfish|carp|eel|shrimps?|prawns?|crabs?|lobsters?|crayfish|crawfish|clams?|mussels?|oysters?|scallops?|squid|octopus|calamari|shellfish|seafood|anchov(y|ies)|flounder|sole|perch|pike|grouper|mahi|swordfish|conch|snails?)\b/i;
const EGG = /\beggs?\b|\begg (white|yolk)s?\b/i;
/** Already cooked or cured when bought, so no cooking step is needed. */
const READY =
  /\b(cooked|canned|tinned|smoked|cured|deli|rotisserie|leftover|prosciutto|salami|pepperoni|ham|hot dogs?|frankfurters?|anchov(y|ies)|(canned )?tuna (in|fish)|sardines?|gelatin|lard|drippings|crab ?sticks?|surimi|bonito|hard[- ]boiled|boiled eggs?|dried shrimps?)\b|\b(chicken|beef|veal|pork|fish|meat|turkey|duck|goose|bacon|lamb|shrimp|oyster|seafood|steak|clam|poultry)[- ]?(flavou?red )?(broth|stock|bouillon|consomm[eé]|fat|powder|seasoning|flavou?r(ing)?|soup|paste|sauce|gravy|(stock |bouillon )cubes?|base|grease|extract|juice)\b/i;

const COOKED =
  /\b(bak(e|es|ed|ing)|boil(s|ed|ing)?|fr(y|ies|ied|ying)|deep[- ]fr\w+|simmer\w*|roast\w*|grill\w*|saut[eé]\w*|cook(s|ed|ing)?|broil\w*|steam(s|ed|ing)?|stew\w*|poach\w*|brais\w*|brown(s|ed|ing)?|microwav\w*|barbecu\w*|bbq|oven|sear(s|ed|ing)?|heat(s|ed|ing)?|stir[- ]fr\w+|scrambl\w*|toast\w*|crock|slow cooker|pressure cook\w*|smok(e|ed|ing)|bring to (a|the)|skillet|griddle|waffle iron|rotisserie|caramelize)\b/i;

/** Enough heat for egg; "melt over low heat" isn't. */
const EGG_COOKED =
  /\b(bak(e|es|ed|ing)|oven|fr(y|ies|ied|ying)|boil\w*|simmer\w*|cook(s|ed|ing)?|steam\w*|poach\w*|scrambl\w*|grill\w*|griddle|microwav\w*|broil\w*|roast\w*|saut[eé]\w*|waffle iron|thicken\w*)\b/i;

/** Anything here needs a person to look at it. */
const HAZARDS: [IssueCode, RegExp, string][] = [
  [
    "PRESERVING",
    /\b(canning|canner|water[- ]bath (can|process)\w*|process (the )?jars|steriliz\w+ (the )?(jars?|bottles?|lids?)|(hot|clean|sterile|sterilized|sealed|mason|preserving|kilner) jars?|(jars?|bottles?)[^.]{0,30}\bseal|seal\w* (the |in |into )?(jars?|bottles?|lids?)|headspace|cool,? (and )?dark place|dark,? cool place|shelf[- ]stable|preserv(e|es|ing) (for|in|the)|keeps? for (several |many )?(months|years))\b/i,
    "preserving or canning",
  ],
  [
    "FERMENTING",
    /\b(kombucha|sauerkraut|kimchi|lacto[- ]?ferment\w*|natto|tempeh|miso making|koji|kefir|kvass|fish sauce making|garum|injera starter|airlock)\b|\bferment\w*\b/i,
    "fermenting",
  ],
  [
    "CURING",
    /\b(curing|cure (the )?(meat|fish|beef|pork|ham|salmon)|curing salt|pink salt|prague powder|saltpet(er|re)|sodium nitrit\w*|jerky|biltong|gravlax|gravad|dry[- ]aged?|home[- ]?smok\w+|cold[- ]smok\w+|sausage casings?|hog casings?|stuff (the )?casings?)\b/i,
    "curing, drying or smoking meat",
  ],
  [
    "RAW_ANIMAL",
    /\b(ceviche|cebiche|tartare|tartar steak|carpaccio|sashimi|sushi|poke bowl|crudo|kibbeh? nayy?eh|kitfo|yukhoe|yukke|mett\b|raw (meat|beef|fish|salmon|tuna|oysters?|eggs?|egg (yolks?|whites?)|chicken|pork|milk|shellfish)|unpasteuri[sz]ed|uncooked eggs?|eggnog|egg nog|mayonnaise recipe|steak tartare|zabaglione|raw[- ]egg|rare (beef|burger|chicken|pork))\b/i,
    "raw meat, fish, eggs or milk",
  ],
  [
    "ALCOHOL_MAKING",
    /\b(homebrew\w*|home[- ]brew\w*|distill?(ing|ation|ed spirits)|moonshine|brew(ing)? (your own )?(beer|ale|mead|cider)|brewer'?s yeast|liqueurs? at home|limoncello|everclear|grain alcohol|wine yeast|pitch the yeast|demijohn|carboy|fermenter|mead|hooch)\b/i,
    "making alcohol",
  ],
  [
    "HAZARD",
    /\b(garlic (in|infused) (olive )?oil|garlic oil|infused oil|foraged?|forage for|wild (mushrooms?|plants?|greens?|berries)|fiddleheads?|elderberr\w+|nettles?|pokeweed|poke sallet|dandelions?|acorns?|ackee|cassava|manioc|lupins?|bitter almonds?|apricot kernels?|fugu|puffer ?fish|lye|sodium hydroxide|slaked lime|calcium hydroxide|cannabis|marijuana|thc|hash(ish)?|ayahuasca|peyote|insects?|crickets?|grubs?|brains?|blood|placenta|raw sprouts|alfalfa sprouts|bean sprouting|grow(ing)? sprouts|dry ice|liquid nitrogen|lutefisk|rhubarb lea(f|ves)|castor beans?|tonka|sassafras|comfrey|ephedra|kava|silica|borax|bleach|ammonia|tobacco|nicotine|taro lea(f|ves)|dasheen|callaloo|cocoyam lea(f|ves)|foxglove|oleander|hemlock|nightshade|lily of the valley|datura|essential oils?|food[- ]grade|turpentine|kerosene|gasoline|antifreeze|rubbing alcohol|methanol|activated charcoal|colloidal|gold leaf|morels?|chanterelles?|flamb[eé]\w*|ignit\w+|set (it |them )?alight|edible cookie dough|raw (cookie )?dough|raw flour)\b/i,
    "a possible hazard",
  ],
  [
    "INFANT_OR_MEDICAL",
    /\b(infants?|bab(y|ies) (food|formula)|toddlers?|newborns?|breast ?milk|baby['’]s|(dog|cat|pet) (food|treats?|biscuits?)|remed(y|ies)|cures? (a |the )?(cold|flu|cancer|diabetes|hangover)|medicinal|medicine|detox\w*|cleanse|weight[- ]loss|diabetics?|allergen[- ]free|safe for (people|those|anyone) with)\b/i,
    "infant food, pets or health claims",
  ],
];

/** Old or imported texts, which need extra credit. */
const IMPORTED =
  /^(1881|gutenberg|household cyclopedia|decameron|hartshorne|beeton|oscookbook|opensource|pd-.*|.*import.*)$/;
const UNFINISHED =
  /^(incomplete recipe|cookstub|cookwork|stub|clarify|metricate|cleanup.*|delete|rfd|query|vfd|copyvio|disputed|warning|xwarning|tone|merge.*|move to.*|qr-.*|nowcommons)$/;

/** `uses`: how many recipes call for each ingredient. */
export function checkRecipe(
  recipe: ParsedRecipe,
  uses?: ReadonlyMap<string, number>,
): Checked {
  const issues: Issue[] = [];
  const add = (code: IssueCode, detail: string) =>
    issues.push({ code, detail: detail.slice(0, 200) });

  const of = (...kinds: RecipeLine["kind"][]) =>
    recipe.lines.filter((line) => kinds.includes(line.kind));
  const ingredients = of("INGREDIENT", "OPTIONAL_INGREDIENT");
  const required = of("INGREDIENT");
  const steps = of("STEP");
  const stepText = steps.map((line) => line.text).join(" ");
  const ingredientText = ingredients.map((line) => line.text).join("\n");
  const everything = `${recipe.title}\n${recipe.categories.join("\n")}\n${recipe.fullText}\n${recipe.lines.map((line) => line.text).join("\n")}`;

  // Form.
  for (const template of recipe.templates) {
    if (UNFINISHED.test(template)) add("INCOMPLETE", `Marked: ${template}`);
    if (IMPORTED.test(template)) add("IMPORTED_TEXT", `Marked: ${template}`);
    if (/^raw-(eggs|meat)$/.test(template)) {
      add("RAW_ANIMAL", `Marked: ${template}`);
    }
    if (template === "cannabis") add("HAZARD", "Marked: cannabis");
  }
  if (recipe.lines.some((line) => /￼|\{\||\[\[|\{\{|\}\}/.test(line.text))) {
    add("UNREADABLE", `Formatting that couldn't be read (${UNREADABLE})`);
  }
  if (required.length < 3) {
    add("FEW_INGREDIENTS", `${required.length} ingredients`);
  }
  if (ingredients.length > 40 || steps.length > 40 || stepText.length > 8000) {
    add("TOO_LONG", `${ingredients.length} ingredients, ${steps.length} steps`);
  }
  for (const line of ingredients) {
    const odd = oddAmount(line.text);
    if (odd) add("ODD_AMOUNT", odd);
  }

  // Safety.
  for (const [code, pattern, label] of HAZARDS) {
    const found = findHazard(code, pattern, everything, recipe);
    if (found) add(code, `${label}: “${found}”`);
  }

  if (
    /\b(jams?|jelly|jellies|marmalade|chutney|relish|pickles|pickled|preserves|conserve)\b/i.test(
      recipe.title,
    ) &&
    !/sandwich|roll|cake|cookie|pie|tart|fried|salad|doughnut|bread/i.test(
      recipe.title,
    )
  ) {
    add("PRESERVING", `Usually kept in jars: “${recipe.title}”`);
  }
  const leftOut = leftOutTooLong(recipe, stepText);
  if (leftOut) add("LEFT_OUT", leftOut);
  const beverage = recipe.categories.some((c) =>
    /drink|beverage|liqueur/.test(c),
  );
  if (
    beverage &&
    (/\byeast\b/i.test(ingredientText) ||
      (/\b(vodka|rum|brandy|spirits?|whisk(e)?y|gin)\b/i.test(ingredientText) &&
        /\b(days?|weeks?|months?)\b/i.test(stepText)))
  ) {
    add("ALCOHOL_MAKING", "A fermented or infused drink");
  }
  for (const line of ingredients) {
    // Raw ones are poisonous unless boiled hard first.
    if (
      /\bkidney beans?\b/i.test(line.text) &&
      !/\b(cans?|canned|tins?|tinned|cooked|jars?)\b/i.test(line.text)
    ) {
      add("HAZARD", `Dried kidney beans: “${line.text}”`);
    }
    if (
      /\bsprouts?\b/i.test(line.text) &&
      !/brussels?/i.test(line.text) &&
      !COOKED.test(stepText)
    ) {
      add("HAZARD", `Raw sprouts: “${line.text}”`);
    }
  }
  if (
    /no[- ]bake/i.test(everything) &&
    ingredients.some(
      (line) =>
        /\bflour\b/i.test(line.text) && !/almond|coconut|oat/i.test(line.text),
    )
  ) {
    add("HAZARD", "Flour that isn't baked");
  }

  const temperatures = new Set<Temperature>();
  let needsCooking = "";
  let eggLine = "";
  for (const line of ingredients) {
    // The linked page too: "2 lb chuck" links to Beef.
    const text = `${line.text} ${line.ingredients.join(" ")}`;
    const ready = READY.test(text);
    if (POULTRY.test(text) && !/\beggs?\b/i.test(text)) {
      if (!ready) needsCooking ||= text;
      if (!ready || /\b(sausages?|ground)\b/i.test(text)) {
        temperatures.add("POULTRY");
      }
    } else if (GROUND.test(text)) {
      needsCooking ||= text;
      temperatures.add("GROUND_MEAT");
    } else if (MEAT.test(text) && !ready) {
      needsCooking ||= text;
      temperatures.add("WHOLE_MEAT");
    } else if (FISH.test(text) && !ready) {
      needsCooking ||= text;
      temperatures.add("FISH");
    }
    if (
      EGG.test(text) &&
      !/\b(eggplants?|noodles?|egg ?less|replacer|substitute)\b/i.test(text)
    ) {
      if (!ready) {
        needsCooking ||= text;
        eggLine ||= text;
      }
      temperatures.add("EGGS");
    }
  }
  if (needsCooking && !COOKED.test(stepText)) {
    add("NOT_COOKED", `No cooking step for “${needsCooking}”`);
  }
  // Egg that's only chilled or whipped, not cooked through.
  if (
    eggLine &&
    (!EGG_COOKED.test(stepText) ||
      (/\b(chill\w*|refrigerat\w*|fridge|freez\w*)\b/i.test(stepText) &&
        !/\b(bak(e|ed|ing)|oven|fr(y|ied|ying)|boil\w*|simmer\w*|steam\w*|griddle|deep[- ]fry\w*)\b/i.test(
          stepText,
        )))
  ) {
    add("RAW_ANIMAL", `Egg that may not be cooked: “${eggLine}”`);
  }
  // Foods usually made with egg that stays raw.
  if (
    EGG.test(ingredientText) &&
    /\b(mayonnaise|aioli|tiramisu|mousse|hollandaise|b[eé]arnaise|caesar|royal icing|marzipan|ice cream|semifreddo|meringue pie|chiffon|buttercream|eggnog|egg cream|flip|sour\b|no[- ]bake|cookie dough|soft[- ]boiled|sunny[- ]side|poached eggs?|over[- ]easy|carbonara|coddled|parfait|nougat|marshmallow)/i.test(
      `${recipe.title} ${recipe.categories.join(" ")}`,
    )
  ) {
    add("RAW_ANIMAL", "Often made with egg that isn't fully cooked");
  }
  const low = lowTemperature(stepText, temperatures);
  if (low) add("LOW_TEMPERATURE", low);
  issues.push(...strictChecks(recipe, temperatures, uses));
  return { issues, temperatures: [...temperatures] };
}

const isDough = (recipe: ParsedRecipe) =>
  recipe.categories.some((c) =>
    /bread|yeast|pizza|pastry|bun|cake|dough|cookie|bak/.test(c),
  ) || /bread|dough|pizza|bun|roll|bagel|brioche|sourdough/i.test(recipe.title);

/** Food left at room temperature for hours (dough is fine). */
function leftOutTooLong(recipe: ParsedRecipe, steps: string): string | null {
  if (isDough(recipe)) return null;
  const place =
    "(room temperature|on (the|a) (counter|table)|warm place|unrefrigerated|in the sun)";
  const long =
    "(overnight|\\b([3-9]|\\d\\d)(\\s*[–-]\\s*\\d+)? hours|days?\\b|weeks?\\b)";
  const found =
    new RegExp(`${place}[^.]{0,60}${long}`, "i").exec(steps) ??
    new RegExp(`${long}[^.]{0,40}${place}`, "i").exec(steps);
  if (!found) return null;
  // "Bring to room temperature ... refrigerate for 2 days" is fine.
  return /refrigerat|fridge|chill/i.test(found[0]) ? null : found[0];
}

/** Bread "ferments" safely, and other harmless uses of alarming words. */
function findHazard(
  code: IssueCode,
  pattern: RegExp,
  text: string,
  recipe: ParsedRecipe,
): string | null {
  let searched = text;
  if (code === "FERMENTING") {
    if (isDough(recipe)) return null;
    searched = text.replace(
      /\bfermented (black beans?|soy\w*|bean\w*|shrimp|fish|chil\w+|tofu)/gi,
      "",
    );
  }
  if (code === "HAZARD") {
    searched = text.replace(
      /\b(canned|tinned|cooked) (red )?kidney beans?/gi,
      "",
    );
  }
  return pattern.exec(searched)?.[0] ?? null;
}

const NUMBER = /^\D{0,3}?(\d+(?:\.\d+)?)?\s*([½¼¾⅓⅔⅛])?(?:\s*(\d+)\/(\d+))?/;
const FRACTIONS: Record<string, number> = {
  "½": 0.5,
  "¼": 0.25,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 0.125,
};

/** Amounts of strong ingredients that are probably a mistake. */
function oddAmount(text: string): string | null {
  const match = NUMBER.exec(text);
  let amount = Number(match?.[1] ?? 0) + (FRACTIONS[match?.[2] ?? ""] ?? 0);
  if (match?.[3] && Number(match[4]))
    amount += Number(match[3]) / Number(match[4]);
  if (amount <= 0) return null;
  const cups = /\bcups?\b/i.test(text);
  const spoons = /\b(tbsps?|tablespoons?)\b/i.test(text);
  const limits: [RegExp, number, number][] = [
    // ingredient, cups, tablespoons
    [/\b(baking (soda|powder)|bicarbonate)\b/i, 0.34, 6],
    [/\b(nutmeg|mace|cloves?, ground|ground cloves?)\b/i, 0.1, 2],
    [/\b(cayenne|chil[ei] powder|hot sauce)\b/i, 1, 12],
    [/(?<!un)(?<!un-)\bsalt\b(?!ed)/i, 1, 12],
    [/\b(yeast)\b/i, 0.5, 6],
    [/\b(almond|peppermint|wintergreen|mint) (extract|oil|essence)\b/i, 0.1, 2],
  ];
  for (const [pattern, maxCups, maxSpoons] of limits) {
    if (!pattern.test(text)) continue;
    if ((cups && amount > maxCups) || (spoons && amount > maxSpoons)) {
      return text.slice(0, 80);
    }
  }
  return amount > 9999 ? text.slice(0, 80) : null;
}

const MINIMUM_F: Record<Temperature, number> = {
  POULTRY: 165,
  GROUND_MEAT: 160,
  WHOLE_MEAT: 145,
  FISH: 145,
  EGGS: 160,
};

/** An "internal temperature" below what's safe for what's in it. */
function lowTemperature(
  steps: string,
  temperatures: ReadonlySet<Temperature>,
): string | null {
  const meats = (
    ["POULTRY", "GROUND_MEAT", "WHOLE_MEAT", "FISH"] as const
  ).filter((t) => temperatures.has(t));
  const minimum = Math.max(145, ...meats.map((t) => MINIMUM_F[t]));
  const pattern =
    /\b(internal|thermometer|probe|core|center|centre|reach\w*|registers?)\b[^.]{0,60}?(\d{2,3})\s*°?\s*(F|C)\b/gi;
  for (const match of steps.matchAll(pattern)) {
    const value = Number(match[2]);
    const f = match[3]?.toUpperCase() === "C" ? (value * 9) / 5 + 32 : value;
    if (f >= 90 && f < minimum - 1) return match[0].slice(0, 120);
  }
  if (meats.length === 0) return null;
  // Meat cooked below any safe temperature ("40°C oven").
  const cool =
    /(\d{2,3})\s*°\s*(F|C)\b(?![^.]{0,30}\b(water|yeast|milk|oil)\b)/gi;
  for (const match of steps.matchAll(cool)) {
    const value = Number(match[1]);
    const f = match[2]?.toUpperCase() === "C" ? (value * 9) / 5 + 32 : value;
    if (f >= 95 && f < 140) return `Cooked at ${match[0]}`;
  }
  if (
    /\b(rare|medium[- ]rare|blue rare|pink in the (middle|cent))/i.test(steps)
  ) {
    return "Served rare or pink";
  }
  return null;
}

/** Two pages with the same ingredients: the later one is the duplicate. */
export function markDuplicates(
  recipes: { recipe: ParsedRecipe; checked: Checked }[],
): void {
  const seen = new Map<string, string>();
  for (const { recipe, checked } of recipes) {
    const key = recipe.lines
      .filter((line) => line.kind === "INGREDIENT")
      .map((line) => line.text.toLowerCase())
      .sort()
      .join("|");
    const first = seen.get(key);
    if (first !== undefined && key.length > 20) {
      checked.issues.push({ code: "DUPLICATE", detail: `Same as ${first}` });
    } else seen.set(key, recipe.title);
  }
}
