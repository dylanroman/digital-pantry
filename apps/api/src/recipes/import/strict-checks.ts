/**
 * Stricter rules for publishing without review: how meat is handled and
 * cooked, what's risky to make at home, and whether the recipe holds together.
 */

import type { Issue, IssueCode, Temperature } from "./checks.js";
import { type ParsedRecipe, type RecipeLine, STAPLES } from "./cookbook.js";

const MEATS: Temperature[] = ["POULTRY", "GROUND_MEAT", "WHOLE_MEAT", "FISH"];

/** Says how to tell it's done... */
const DONE =
  /\b(internal(ly)?|thermometer|cooked (through|thoroughly|completely)|cook(s|ed)? (it )?(through|thoroughly|completely)|no longer pink|not pink|no pink|juices? (run|are|is)|opaque|flak(e|es|y|ing)|well[- ]done|fully cooked|completely cooked|thoroughly cooked|fork[- ]tender|falls? (off|apart)|(shells?|they|all|mussels|clams) (have )?open(ed)?|until (the |all )?(meat|beef|pork|lamb|veal|chicken|turkey|duck|poultry|fish|shrimps?|prawns?|seafood|sausages?|meatballs?|patties)[^.]{0,40}(done|cooked|tender|soft|browned|firm|pink and|white|dry))\b/i;
/** ...or cooks it long enough: 20 minutes or more, or hours. */
const MINUTES =
  /\b(\d{1,3})(?:\s*(?:–|-|to)\s*(\d{1,3}))?\s*(?:more |additional )?min(?:ute)?s?\b/gi;
const HOURS =
  /\b(\d+|an?|one|two|three|four|½|1½)\s*(?:–|-|to)?\s*\d*\s*½?\s*hours?\b/i;
const HEAT =
  /\b(bak|roast|simmer|boil|stew|brais|cook|grill|smok|steam|fry|frie|oven|heat|broil|poach)\w*/i;

/** An ingredient fewer recipes than this call for may be a mistake. */
const MIN_USES = 3;

const line = (text: string, max = 110) => text.slice(0, max);

export function strictChecks(
  recipe: ParsedRecipe,
  temperatures: ReadonlySet<Temperature>,
  uses?: ReadonlyMap<string, number>,
): Issue[] {
  const issues: Issue[] = [];
  const add = (code: IssueCode, detail: string) =>
    issues.push({ code, detail: line(detail, 200) });
  const of = (...kinds: RecipeLine["kind"][]) =>
    recipe.lines.filter((l) => kinds.includes(l.kind));
  const ingredients = of("INGREDIENT", "OPTIONAL_INGREDIENT");
  const required = of("INGREDIENT");
  const steps = of("STEP").map((l) => l.text);
  const stepText = steps.join(" ");
  const ingredientText = ingredients.map((l) => l.text).join("\n");
  const shown = [
    recipe.title,
    recipe.description,
    stepText,
    ingredientText,
    ...of("WARNING").map((l) => l.text),
  ].join("\n");
  const meat = MEATS.some((t) => temperatures.has(t));

  // Meat and fish.
  if (meat) {
    add("MEAT_OR_FISH", "Has raw meat or fish, so it needs approval");
  }
  if (meat && !saysWhenDone(steps)) {
    add("NO_DONENESS", "Doesn't say how long, or how to tell it's cooked");
  }
  const washing =
    /\b(wash|rinse)\b[^.]{0,30}\b(chicken|turkey|poultry|duck|goose|hen|meat)\b/i.exec(
      stepText,
    );
  if (washing) add("RAW_HANDLING", `Rinsing raw meat: “${washing[0]}”`);
  const marinade =
    /\b((remaining|reserved?|leftover|rest of the|excess|extra) (of the )?marinade|(brush|baste|basting|drizzle|pour|serve|spoon)\w*[^.]{0,40}\bmarinade)\b/i.exec(
      stepText,
    );
  if (
    meat &&
    marinade &&
    !/boil[^.]{0,40}marinade|marinade[^.]{0,60}boil/i.test(stepText)
  ) {
    add("RAW_HANDLING", `Marinade from raw meat: “${marinade[0]}”`);
  }
  if (
    meat &&
    /\b(marinat\w*|marinade)\b[^.]{0,80}\b(overnight|hours?)\b/i.test(
      stepText,
    ) &&
    !/refrigerat|fridge|chill|\bcold\b|\bice\b|cool place/i.test(stepText)
  ) {
    add("RAW_HANDLING", "Marinating without refrigeration");
  }
  if (
    temperatures.has("POULTRY") &&
    /\bstuff\w*[^.]{0,40}\b(cavity|bird|turkey|chicken|goose|duck)\b/i.test(
      stepText,
    ) &&
    !/165\s*°?\s*F|74\s*°?\s*C/i.test(stepText)
  ) {
    add("RAW_HANDLING", "Stuffed poultry without a temperature");
  }
  if (
    /slow[- ]?cooker|crock/i.test(shown) &&
    /\bfrozen (chicken|beef|pork|meat|turkey|fish)/i.test(shown)
  ) {
    add("RAW_HANDLING", "Frozen meat in a slow cooker");
  }
  if (
    /slow[- ]?cooker|crock/i.test(shown) &&
    /\b(dried|dry) (\w+ )?beans?\b/i.test(ingredientText)
  ) {
    add("HAZARD", "Dried beans in a slow cooker");
  }
  const odd = ingredients.find((l) =>
    /\b(livers?|kidneys?(?! ?beans?)(?!,[^)]*(bean|pea))|tripe|tongues?|gizzards?|sweetbreads?|chitterlings?|intestines?|trotters?|(?<!artichoke |palm |lettuce |celery )\bhearts?(?! of)|venison|boar|bear(?!['’])|rabbit|squirrel|goat meat|bison|elk|frogs?|snails?|alligator|pheasant|quail(?! eggs?)|pigeon(?! peas?)|turtle(?! beans?)|offal|testicles?|lungs?|spleen)\b/i.test(
      l.text,
    ),
  );
  if (odd && !/goat'?s? (milk|cheese)/i.test(odd.text)) {
    add("OFFAL_OR_GAME", line(odd.text));
  }

  // Risky to do at home.
  const frying =
    /\bdeep[- ]?(fat[- ])?fr(y|ying|ied|yer)\b|\b(oil|fat|lard) for (deep )?frying\b|\bheat (the )?oil (to|until)[^.]{0,20}(3[2-9]\d|1[6-9]\d)/i.exec(
      shown,
    );
  if (frying) add("DEEP_FRYING", `“${frying[0]}”`);
  const spirits = ingredients.find((l) =>
    /\b(vodka|rum|whisk(e)?y|bourbon|scotch(?! bonnet)|gin|tequila|mezcal|brandy|cognac|calvados|grappa|liqueur|liquor|schnapps|vermouth|absinthe|amaretto|kahl[uú]a|cointreau|triple sec|kirsch(wasser)?|sambuca|ouzo|raki|sake|soju|curaçao)\b(?! (extract|flavou?ring|essence))/i.test(
      l.text,
    ),
  );
  if (spirits) add("ALCOHOL", line(spirits.text));
  if (
    recipe.categories.some((c) =>
      /alcohol|cocktail|wine drink|punch/.test(c),
    ) ||
    /cocktail(?! sauce)|sangria|mulled wine|hot toddy/i.test(recipe.title)
  ) {
    add("ALCOHOL", "An alcoholic drink");
  }
  if (
    /\brennet\b|cheese ?cloth[^.]{0,60}curds?|curds?[^.]{0,60}cheese ?cloth|(homemade|fresh) (cheese|yogh?urt)/i.test(
      `${recipe.title} ${stepText}`,
    )
  ) {
    add("HOMEMADE_DAIRY", "Making cheese or yogurt");
  }
  const twoHours =
    /\b(room temperature|warm place|counter|unrefrigerated)\b[^.]{0,50}\b(2|two) hours\b/i.exec(
      stepText,
    );
  if (
    twoHours &&
    (meat ||
      /\b(milk|cream|eggs?|cheese|rice|yogh?urt)\b/i.test(ingredientText))
  ) {
    add("LEFT_OUT", `“${twoHours[0]}”`);
  }
  const overnight =
    /\b(dry|stand|rest|sit|leave|left|let)\b[^.]{0,40}\bovernight\b/i.exec(
      stepText,
    );
  if (
    overnight &&
    (meat ||
      /\b(milk|cream|eggs?|cheese|yogh?urt|cooked rice)\b/i.test(
        ingredientText,
      )) &&
    !/refrigerat|fridge|chill|\bcold\b/i.test(stepText)
  ) {
    add("LEFT_OUT", `“${overnight[0]}”`);
  }
  const badTemperature = temperatureMistake(stepText);
  if (badTemperature) add("BAD_TEMPERATURE", badTemperature);

  // Does it hold together?
  if (steps.length < 3 || stepText.length < 200) {
    add("FEW_STEPS", `${steps.length} steps, ${stepText.length} letters`);
  }
  // Optional ones too: they get eaten as well.
  const unknown = ingredients.filter((l) => l.ingredients.length === 0);
  if (unknown.length > 0) {
    add("UNKNOWN_INGREDIENTS", unknown.map((l) => line(l.text, 40)).join("; "));
  }
  for (const l of ingredients) {
    const conversion = conversionMistake(l.text);
    if (conversion) add("ODD_AMOUNT", conversion);
  }
  const rare = uses
    ? ingredients.find(
        (l) =>
          l.ingredients.length > 0 &&
          l.ingredients.every((name) => (uses.get(name) ?? 0) < MIN_USES),
      )
    : undefined;
  if (rare) add("RARE_INGREDIENT", line(rare.text));
  const measured = required.filter((l) =>
    /\d|[½¼¾⅓⅔⅛⅜⅝⅞]|\b(an?|one|two|three|few|some|pinch|dash|handful|to taste|as needed|salt|pepper|water|oil)\b/i.test(
      l.text,
    ),
  );
  if (required.length > 0 && measured.length / required.length < 0.75) {
    add(
      "VAGUE_AMOUNTS",
      `${required.length - measured.length} of ${required.length} without an amount`,
    );
  }
  // "Then follow the pie crust recipe" isn't complete here.
  const elsewhere =
    /\b(follow|see|use|according to|as (in|per|directed in))\b[^.]{0,40}\b(recipe|instructions (in|for|on))\b/i.exec(
      stepText,
    );
  if (elsewhere) add("INCOMPLETE", `Needs another recipe: “${elsewhere[0]}”`);
  const unused = required.filter(
    (l) =>
      !l.ingredients.some((name) => STAPLES.has(name)) &&
      !mentioned(l, stepText),
  );
  if (
    !/\b(all|remaining|rest|other|dry|wet|following|everything|ingredients|seasonings?|spices|vegetables|mixture|sauce|dressing|batter|dough|marinade|filling|topping|herbs)\b/i.test(
      stepText,
    ) &&
    unused.length / Math.max(1, required.length) > 0.2
  ) {
    add("UNUSED_INGREDIENTS", unused.map((l) => line(l.text, 40)).join("; "));
  }
  if (
    /\b(you'll|it will|may) be inedible|maybe it(’|')?ll work|not sure (if|how)|haven'?t tried|never tried|untested|i (guess|think|forgot)|\?\?|todo|tbd|xxx\b/i.test(
      shown,
    )
  ) {
    add("UNSURE", "The author isn't sure, or it isn't finished");
  }

  // Someone else's text, or not fit for everyone.
  const source =
    /adapted from|taken from|copied from|courtesy of|reprinted|©|\bcopyright|all rights reserved|with permission|from the (book|cookbook|website|blog|package|box|back of)|recipe (is )?(by|from) [A-Z]|https?:|www\.|\.com\b|\b(martha stewart|julia child|emeril|jamie oliver|gordon ramsay|alton brown|food network|betty crocker|better homes|paula deen|rachael ray|america's test kitchen)\b/i.exec(
      `${shown}\n${recipe.fullText}`,
    );
  if (source) add("COPIED", `“${source[0]}”`);
  const words =
    /\b(fuck\w*|shit|shitty|damn|crap|bitch|bastard|asshole|sex(y|ual)?|aphrodisiac|penis|retard\w*|idiot|stupid|kill yourself|(get|getting|gets) drunk|hangover)\b/i.exec(
      shown,
    );
  if (words) add("LANGUAGE", `“${words[0]}”`);
  return issues;
}

/** A sign that it's done, or at least 20 minutes of heat in one step. */
function saysWhenDone(steps: string[]): boolean {
  if (steps.some((step) => DONE.test(step))) return true;
  return steps.some((step) =>
    step.split(/(?<=[.;])\s/).some((sentence) => {
      if (!HEAT.test(sentence)) return false;
      if (/refrigerat|fridge|marinat|chill|soak/i.test(sentence)) return false;
      if (HOURS.test(sentence)) return true;
      return [...sentence.matchAll(MINUTES)].some(
        (match) => Number(match[1]) >= 20,
      );
    }),
  );
}

function mentioned(item: RecipeLine, stepText: string): boolean {
  const steps = stepText.toLowerCase();
  const names = `${item.text} ${item.ingredients.join(" ")}`.toLowerCase();
  return [...names.matchAll(/[a-zà-ÿ]{4,}/g)].some(([word]) =>
    steps.includes(word.slice(0, Math.max(4, word.length - 2))),
  );
}

const FRACTIONS: Record<string, number> = {
  "½": 0.5,
  "¼": 0.25,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 0.125,
};
const MILLILITERS: Record<string, number> = {
  teaspoon: 4.93,
  tsp: 4.93,
  tablespoon: 14.8,
  tbsp: 14.8,
  cup: 237,
  quart: 946,
};

/** "¼ teaspoon (60 ml)": the two amounts disagree by more than half. */
function conversionMistake(text: string): string | null {
  const match =
    /^(\d+)?\s*([½¼¾⅓⅔⅛])?\s*(teaspoon|tsp|tablespoon|tbsp|cup|quart)s?\.?\s*\((?:about |~)?(\d+(?:\.\d+)?)\s*(ml|milliliters?|millilitres?)\b/i.exec(
      text,
    );
  if (!match) return null;
  const amount = Number(match[1] ?? 0) + (FRACTIONS[match[2] ?? ""] ?? 0);
  const expected = amount * (MILLILITERS[(match[3] ?? "").toLowerCase()] ?? 0);
  const ratio = expected > 0 ? Number(match[4]) / expected : 1;
  return ratio > 1.5 || ratio < 0.6 ? line(text) : null;
}

/** "350°F (220°C)" doesn't agree; 350 °C is no home oven. */
function temperatureMistake(steps: string): string | null {
  const pairs =
    /(\d{3})\s*°?\s*F\b\s*[^\w.]{1,4}\s*(?:about |approx\w* )?(\d{2,3})\s*°?\s*C\b|(\d{2,3})\s*°?\s*C\b\s*[^\w.]{1,4}\s*(?:about |approx\w* )?(\d{3})\s*°?\s*F\b/g;
  for (const match of steps.matchAll(pairs)) {
    const f = Number(match[1] ?? match[4]);
    const c = Number(match[2] ?? match[3]);
    if (Math.abs(((f - 32) * 5) / 9 - c) > 15) return `“${match[0]}”`;
  }
  for (const match of steps.matchAll(/(\d{3})\s*°\s*(C|F)\b/g)) {
    const limit = match[2] === "C" ? 290 : 550;
    if (Number(match[1]) > limit) return `“${match[0]}”`;
  }
  return null;
}
