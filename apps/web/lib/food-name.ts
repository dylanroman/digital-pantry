import type { FoodSummary, UsdaDataType } from "./api/types";

/**
 * Short names for USDA foods. USDA names list what a food is and then how it
 * comes ("Chicken, breast, boneless, skinless, raw"); this splits them into a
 * name ("Chicken Breast") and attributes ("Boneless", "Skinless", "Raw").
 * Only for showing: matching, searching and the API use the full name.
 */

export interface SimpleName {
  name: string;
  attributes: string[];
}

interface NamedFood {
  foodName: string;
  /** Null for custom foods, which keep the name they were given. */
  dataType: UsdaDataType | null;
  brandName?: string | null;
}

export function simplifyName(food: NamedFood): SimpleName {
  const full = food.foodName.replace(/\s+/g, " ").trim();
  if (food.dataType === null) return { name: food.foodName, attributes: [] };
  const { name, attributes } =
    food.dataType === "BRANDED"
      ? branded(full, food.brandName ?? "")
      : generic(full);
  const said = new Set([plain(name)]);
  return {
    name: name || full,
    attributes: attributes
      .map((text) => capitalize(fixCase(text.trim())))
      .filter((text) => {
        const key = plain(text);
        if (!key || said.has(key)) return false;
        said.add(key);
        return true;
      }),
  };
}

export function simpleFood(
  food: Pick<FoodSummary, "foodName" | "usdaDataType" | "brand">,
): SimpleName {
  return simplifyName({
    foodName: food.foodName,
    dataType: food.usdaDataType,
    brandName: food.brand?.brandName,
  });
}

/** "Chicken Breast" */
export function shortName(
  food: Pick<FoodSummary, "foodName" | "usdaDataType" | "brand">,
): string {
  return simpleFood(food).name;
}

/** "Chicken Breast (Boneless, Skinless, Raw)", for telling foods apart. */
export function nameWithAttributes({ name, attributes }: SimpleName): string {
  return attributes.length ? `${name} (${attributes.join(", ")})` : name;
}

/** Every word is in the food's name, as shown or in full: "chicken breast". */
export function matchesWords(
  food: Pick<FoodSummary, "foodName" | "usdaDataType" | "brand">,
  query: string,
): boolean {
  const { name, attributes } = simpleFood(food);
  const text = [food.foodName, name, ...attributes].join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/**
 * Names for foods shown together: those with the same short name also get the
 * attributes they don't all have, "Bananas (Overripe)".
 */
export function distinctNames(
  foods: Pick<FoodSummary, "foodId" | "foodName" | "usdaDataType" | "brand">[],
): Map<string, string> {
  // A food can be listed for two pantries.
  const unique = new Map(foods.map((food) => [food.foodId, simpleFood(food)]));
  const same = new Map<string, SimpleName[]>();
  for (const simple of unique.values()) {
    const key = plain(simple.name);
    const group = same.get(key);
    if (group) group.push(simple);
    else same.set(key, [simple]);
  }
  const names = new Map<string, string>();
  for (const [foodId, { name, attributes }] of unique) {
    const others = same.get(plain(name)) ?? [];
    const differing = attributes.filter((attribute) =>
      others.some((other) => !other.attributes.includes(attribute)),
    );
    names.set(foodId, nameWithAttributes({ name, attributes: differing }));
  }
  return names;
}

// ---------------------------------------------------------------- generic

/** How a food comes, rather than what it is. */
const DESCRIBES = new RegExp(
  `^(?:${[
    // Made, cooked, kept
    "raw",
    "cooked",
    "uncooked",
    "unheated",
    "heated",
    "unprepared",
    "prepared",
    "fresh",
    "frozen",
    "canned",
    "bottled",
    "refrigerated",
    "chilled",
    "sulfured",
    "dried",
    "dry",
    "dehydrated",
    "freeze-dried",
    "boiled",
    "steamed",
    "simmered",
    "stewed",
    "braised",
    "broiled",
    "grilled",
    "roasted",
    "baked",
    "microwaved",
    "fried$",
    "fried (?:in|and)\\b",
    "breaded",
    "brown and serve",
    "pan-?fried",
    "pan-?broiled",
    "pan-?browned",
    "stir-fried",
    "oven[ -]?(?:roasted|heated)",
    "dry[ -]roasted",
    "honey roasted",
    "oil roasted",
    "toasted",
    "untoasted",
    "blanched",
    "smoked",
    "cured",
    "uncured",
    "pickled",
    "brewed",
    "drained",
    "rinsed",
    "undrained",
    "pasteurized",
    "homogenized",
    "fluid",
    "cultured",
    "condensed",
    "concentrate",
    "reconstituted",
    "undiluted",
    "diluted",
    "powder(?:ed)?",
    "instant$",
    "regular$",
    "quick$",
    "commercial(?:ly)?",
    "home(?:made|-prepared)",
    "restaurant-prepared",
    "restaurant$",
    "pre-?packaged",
    "pre-?cooked",
    "shelf[ -]stable",
    "ready",
    "as purchased",
    "dry mix",
    "dry heat",
    "moist heat",
    "packed in",
    "solid pack",
    "solids",
    "regular pack",
    "(?:heavy|light|extra heavy|extra light) syrup",
    "(?:juice|water|syrup) pack",
    "crumbles",
    "carbonated",
    "industrial",
    "imitation$",
    // Cut and shape
    "boneless",
    "bone-in",
    "skinless",
    "skin(?:-on| on| only| not)",
    "peeled",
    "unpeeled",
    "seeded",
    "seedless",
    "dehusked",
    "destemmed",
    "shelled",
    "hulled",
    "dehulled",
    "unshelled",
    "sliced",
    "slices?",
    "diced",
    "chopped",
    "minced",
    "shredded",
    "grated",
    "crumbled",
    "mashed",
    "pureed",
    "cubed",
    "cubes",
    "halves",
    "pieces",
    "sections$",
    "spears$",
    "pitted$",
    "pods$",
    "whole$",
    "ground$",
    "stick$",
    "chunks?$",
    "chunk style",
    "chunky$",
    "tubes",
    "smooth(?: style)?$",
    "crisped",
    "long[ -]grain",
    "medium[ -]grain",
    "short[ -]grain",
    "lip[ -]o(?:ff|n)",
    "heel on",
    "chump off",
    "shank off",
    "meat only",
    "meat (?:and|&) skin",
    "meat and (?:fat|subcutaneous)",
    "flesh(?: and skin)?$",
    "flesh,? ",
    "separable",
    "lean only",
    "lean and fat",
    "trimmed",
    "composite",
    "variety meats",
    "retail (?:parts|cuts)",
    "leaves$",
    "stalk$",
    "bulb$",
    "edible",
    "kernels? on cob",
    "kernels (?:cut )?off",
    "includes?",
    "tops",
    // Content
    "with\\b",
    "without",
    "no\\b",
    "not\\b",
    "non-?fat$",
    "full[ -]fat",
    "fat[ -]free",
    "low(?:er)?[ -]?(?:fat|sodium|calorie|cholesterol|moisture|sugar)",
    "reduced",
    "light$",
    "lite$",
    "diet$",
    "part[ -]skim",
    "part-nonfat",
    "extra lean",
    "\\d[\\d./ ]*%",
    "\\d",
    "\\d+(?:st|nd|rd|th) foods",
    "less than",
    "contains",
    "from\\b",
    "made (?:with|from)",
    "salted",
    "unsalted",
    "lightly salted",
    "salt",
    "low salt",
    "sodium",
    "sweetened",
    "unsweetened",
    "sugar[ -]free",
    "unflavored",
    "unseasoned",
    "enriched",
    "unenriched",
    "fortified",
    "unfortified",
    "vitamin",
    "calcium",
    "bleached",
    "unbleached",
    "whole[ -]grain$",
    "gluten[ -]free",
    "organic",
    "decaffeinated",
    "caffeine",
    "plain$",
    "original$",
    "classic$",
    "mild$",
    "hydrogenated",
    "partially",
    "stabilized",
    "vegetarian$",
    "low moisture",
    "added",
    // Grade, kind of animal, place, time
    "choice",
    "select$",
    "prime$",
    "usda",
    "all (?:grades|types|varieties|classes|commercial|areas|natural)",
    "grade\\b",
    "large$",
    "extra large",
    "medium$",
    "small$",
    "jumbo$",
    "broilers?",
    "roasting$",
    "stewing$",
    "farm[ -]raised",
    "farmed",
    "wild",
    "mixed species",
    "domestic(?:ated)?",
    "rotisserie",
    "wagyu$",
    "imported",
    "australian",
    "new zealand",
    "grass-fed",
    "mature",
    "immature",
    "young$",
    "ripe",
    "overripe",
    "underripe",
    "slightly ripe",
    "year round",
    "winter$",
    "summer$",
    "spring$",
    "fall$",
    "northern",
    "california$",
    "florida$",
    "arizona$",
    "cultivated",
    "unspecified",
    "nfs",
    "ns ",
    "junior$",
    "strained$",
    "toddler$",
    "exposed to",
    "table$",
  ].join("|")})(?![a-z])`,
  "i",
);

/** A first word that only says which shelf it's on: "Nuts, almonds". */
const SHELVES = new Set([
  "nuts",
  "seeds",
  "spices",
  "fish",
  "crustaceans",
  "mollusks",
  "melons",
  "beverages",
  "beverage",
  "alcoholic beverage",
  "alcoholic beverages",
  "cereals",
  "cereals ready-to-eat",
  "candies",
  "snacks",
  "desserts",
  "frozen novelties",
  "game meat",
  "leavening agents",
  "fast foods",
  "fast food",
  "restaurant",
  "school lunch",
  "lunchmeat",
  "sweeteners",
  "meat extender",
  "shortening industrial",
]);
/** Where what follows the food is a filling or flavor, not a kind of it. */
const DISHES = new Set([
  "cereals",
  "cereals ready-to-eat",
  "candies",
  "snacks",
  "desserts",
  "fast foods",
  "fast food",
  "restaurant",
  "school lunch",
]);
/** "Restaurant, Chinese, fried rice", "Babyfood, meat, beef" */
const MENUS: Record<string, RegExp> = {
  restaurant: /^(?:chinese|italian|latino|mexican|family style)$/i,
  babyfood:
    /^(?:fruit|meat|dinner|vegetables?|juice|dessert|cereal|finger snacks)$/i,
};
/** Makers that aren't in capitals. */
const MAKERS =
  /^(?:oscar mayer|nabisco|udi's|vitasoy usa|kraft|keebler|campbell's|pillsbury|kashi|morningstar farms|worthington|loma linda)$/i;

const MEATS = new Set([
  "beef",
  "pork",
  "lamb",
  "veal",
  "chicken",
  "turkey",
  "duck",
  "goose",
  "ostrich",
  "emu",
  "bison",
  "buffalo",
  "elk",
  "deer",
  "venison",
  "goat",
  "rabbit",
  "caribou",
  "moose",
  "pheasant",
  "quail",
  "guinea hen",
]);
/** The cut, before the part of the animal it's from. */
const CUT =
  /\b(?:steaks?|roasts?|chops?|ribs?|ribeye|tenderloin|brisket|flank|tri-tip|filets?|fillets?|medallions?|cutlets?|stew meat|stew|kabobs?|breast|thighs?|wings?|drumsticks?|legs?|shank|bacon|liver|giblets|heart|gizzard|hocks?)\b/i;
/** Meats with a name of their own. */
const OWN_NAME =
  /^(?:ham\b|bacon\b|canadian bacon|prosciutto|pancetta|salami|sausage|hot dog|pastrami|cornish game hens?|capons?|corned beef|spareribs|.*\b(?:hens|capons)$)/i;

const COLORS = /^(?:red|green|yellow|orange|white|black|purple|blue|gold)$/i;

/** Names people use, for what's left after the attributes. */
const COMMON: Record<string, string> = {
  "beans, snap, green": "Green Beans",
  "beans, snap, yellow": "Yellow Wax Beans",
  "beans, snap": "Green Beans",
  "cream, half and half": "Half and Half",
  "cream, heavy whipping": "Heavy Cream",
  "cream, light whipping": "Whipping Cream",
  "lettuce, cos or romaine": "Romaine Lettuce",
  "onions, spring or scallions": "Scallions",
  "onions, young green": "Green Onions",
  "peppers, sweet": "Bell Peppers",
  "peppers, sweet, red": "Red Bell Peppers",
  "peppers, sweet, green": "Green Bell Peppers",
  "peppers, sweet, yellow": "Yellow Bell Peppers",
  "pepper, black": "Black Pepper",
  "pepper, red or cayenne": "Cayenne Pepper",
  "squash, zucchini": "Zucchini",
  "squash, zucchini or cocozelle": "Zucchini",
  "squash, crookneck and straightneck": "Yellow Squash",
  "tortillas, flour": "Flour Tortillas",
  "wheat flour, white": "White Flour",
  "flour, wheat": "Wheat Flour",
  "wheat flour, whole-grain": "Whole Wheat Flour",
  "wheat flours, bread": "Bread Flour",
  "salad dressing, mayonnaise": "Mayonnaise",
  "oil, corn and canola": "Corn and Canola Oil",
  "seaweed, agar": "Agar",
  "syrups, maple": "Maple Syrup",
  "eggs, egg": "Eggs",
  "egg, whole": "Eggs",
  egg: "Eggs",
  "eggs, egg whole": "Eggs",
  "hazelnuts or filberts": "Hazelnuts",
  "pickles, cucumber": "Pickles",
  "cabbage, bok choy": "Bok Choy",
  "cabbage, chinese": "Chinese Cabbage",
  "pasta, spaghetti": "Spaghetti",
  "pasta, macaroni": "Macaroni",
  "milk, imitation": "Imitation Milk",
  "milk, human": "Human Milk",
  "peas, edible-podded": "Snow Peas",
  "mustard, yellow": "Yellow Mustard",
};

/** Said as one: "Ice creams" -> "Ice Cream". */
const SINGULAR: Record<string, string> = {
  puddings: "Pudding",
  "ice creams": "Ice Cream",
  syrups: "Syrup",
  frostings: "Frosting",
  sugars: "Sugar",
  babyfood: "Baby Food",
  "wheat flours": "Wheat Flour",
  "pie crusts": "Pie Crust",
  gelatins: "Gelatin",
};

/** Says what it is without the first word: "Soup, chicken broth". */
const ALONE =
  /\b(?:broth|stock|bouillon|stew|chowder|bisque|gumbo|consomme|gazpacho|gravy|salsa|queso \w+)$/i;

function generic(full: string): SimpleName {
  const attributes: string[] = [];
  const parts = joinLists(splitTop(full)).flatMap((part) => {
    // "Chickpeas (garbanzo beans)": another name or a detail, not the name.
    const text = part.replace(
      /\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g,
      (_, inner) => {
        // Says who hands it out, not what it is.
        if (!/food distribution program/i.test(inner)) attributes.push(inner);
        return " ";
      },
    );
    const trimmed = text.replace(/\s+/g, " ").trim();
    return trimmed ? [trimmed] : [];
  });
  let [head = full, ...rest] = parts;
  const menu = MENUS[head.toLowerCase()];
  const shelf = SHELVES.has(head.toLowerCase()) ? head.toLowerCase() : null;

  // Brands are in capitals: "Cereals ready-to-eat, GENERAL MILLS, CHEERIOS".
  if (isMaker(head) && rest.length > 0) {
    const at = Math.max(
      0,
      rest.findIndex((part) => !isDetail(part)),
    );
    attributes.unshift(head);
    head = rest[at] ?? head;
    return {
      name: title(head),
      attributes: [...without(rest, at), ...attributes],
    };
  }
  // "SILK Plus for Bone Health, soymilk": a product's whole name.
  if (/^[A-Z][A-Z'’&.]{2,}\s/.test(head)) {
    return { name: title(head), attributes: [...rest, ...attributes] };
  }
  if (shelf && rest.length > 0) {
    const brands = rest.filter(isBrand);
    const others = rest.filter((part) => !isBrand(part));
    // Only capitals: the last is the product, not the maker.
    const product =
      brands.length > 0 && !others.some((part) => !isDetail(part))
        ? brands.pop()
        : undefined;
    attributes.unshift(...brands);
    rest = product ? [product, ...others] : others;
    const at = rest.findIndex(
      (part) => product === part || !(isDetail(part) || menu?.test(part)),
    );
    if (at >= 0) {
      const before = rest.slice(0, at);
      head = rest[at] ?? head;
      rest = [...before, ...rest.slice(at + 1)];
    }
  } else if (rest.some(isBrand)) {
    attributes.unshift(...rest.filter(isBrand));
    rest = rest.filter((part) => !isBrand(part));
  }

  const key = head.toLowerCase();
  if (shelf && DISHES.has(shelf)) {
    // "crispy chicken, bacon, and tomato club sandwich" is one dish.
    const list = rest.findIndex((part) => /, and /.test(part));
    if (list >= 0) {
      return {
        name: title([head, ...rest.slice(0, list + 1)].join(", ")),
        attributes: [...rest.slice(list + 1), ...attributes],
      };
    }
    return { name: title(head), attributes: [...rest, ...attributes] };
  }
  if (MEATS.has(key)) {
    const meat = meatName(head, rest);
    return { name: meat.name, attributes: [...meat.rest, ...attributes] };
  }

  // "Flour, wheat, all-purpose": what for says more than what from.
  const use = /flours?$/.test(key)
    ? rest.findIndex((p) => /^(?:all-purpose|bread|cake|pastry)$/i.test(p))
    : -1;
  if (use >= 0) {
    return {
      name: title(`${rest[use]} Flour`),
      attributes: [
        ...without(rest, use),
        ...(key.startsWith("wheat") ? ["Wheat"] : []),
        ...attributes,
      ],
    };
  }

  const kinds: string[] = [];
  const left: string[] = [];
  for (const part of rest) {
    const kind =
      kinds.length < kindsFor(key, kinds, part) &&
      !isDetail(part, key) &&
      !menu?.test(part) &&
      words(part) <= 4;
    (kind ? kinds : left).push(part);
  }
  // "Squash, winter, butternut", "Egg, duck, whole"
  const common = COMMON[[key, ...kinds.map((k) => k.toLowerCase())].join(", ")];
  return {
    name: common ?? joinKinds(head, kinds),
    attributes: [...left, ...attributes],
  };
}

/** How many words for the kind: "Red Bell Peppers", but "Cheddar Cheese". */
function kindsFor(head: string, kinds: string[], part: string): number {
  const first = kinds[0]?.toLowerCase();
  if (!first) return 1;
  if (COLORS.test(part)) {
    return /^(?:peppers?|lettuce|beans)$/.test(head) &&
      /^(?:bell|sweet|leaf|snap)$/.test(first)
      ? 2
      : 1;
  }
  // "Yogurt, Greek" is what it is; its flavor is a detail. Not "Egg, duck".
  return 1;
}

function isDetail(part: string, head = ""): boolean {
  const text = part.toLowerCase();
  if (/^beans?$/.test(head) && /^(?:baked|refried)/.test(text)) return false;
  if (/^bread$/.test(head) && /^(?:100% )?whole[ -]/.test(text)) return false;
  if (/^milk$/.test(head)) {
    if (/^(?:whole|(?:reduced|low|non)[ -]?fat)\b/.test(text)) return false;
    if (/^(?:dry|canned|chocolate)/.test(text)) return false;
  }
  if (/^(?:eggs?|turkey)$/.test(head) && /^whole$/.test(text)) return false;
  if (/^onions?$/.test(head) && /^(?:spring|young)/.test(text)) return false;
  if (/^potatoes$/.test(head) && /^(?:mashed)/.test(text)) return false;
  if (/^cream$/.test(head) && /^(?:light|heavy) whipping/.test(text)) {
    return false;
  }
  if (/^salt$/.test(head) && /^table$/.test(text)) return false;
  if (/^sugars?$/.test(head) && /^powdered$/.test(text)) return false;
  return DESCRIBES.test(part);
}

function joinKinds(head: string, kinds: string[]): string {
  const key = head.toLowerCase();
  const base = SINGULAR[key] ?? head;
  const [first] = kinds;
  if (!first) return title(base);
  // "Egg, yolk"; "Tomato products, paste"
  if (/^eggs?$/.test(key) && /^(?:yolk|white)s?$/i.test(first)) {
    return title(`Egg ${first}`);
  }
  if (key === "tomato products") return title(`Tomato ${first}`);
  // "Milk, buttermilk", "Salad dressing, ranch dressing", "Eggs, egg white"
  if (kinds.length === 1 && (shares(base, first) || ALONE.test(first))) {
    return title(first);
  }
  if (/^(?:cookies|crackers)$/.test(key) && /s$/i.test(first)) {
    return title(first);
  }
  return title(
    [...kinds]
      .reverse()
      .concat(base)
      .join(" ")
      .replace(/ flavor(?:ed)? /i, " "),
  );
}

function meatName(
  head: string,
  rest: string[],
): { name: string; rest: string[] } {
  const isKind = (part: string) =>
    !isDetail(part, head.toLowerCase()) && words(part) <= 5;
  const ground = rest.findIndex((part) => /^ground$/i.test(part));
  if (ground >= 0) {
    return { name: title(`Ground ${head}`), rest: without(rest, ground) };
  }
  const own = rest.findIndex((part) => OWN_NAME.test(part) && words(part) <= 5);
  if (own >= 0) {
    return { name: title(rest[own] ?? head), rest: without(rest, own) };
  }
  let at = rest.findIndex((part) => isKind(part) && CUT.test(part));
  if (at < 0) at = rest.findIndex(isKind);
  if (at < 0) return { name: title(head), rest };
  let cut = rest[at] ?? "";
  let left = without(rest, at);
  const next = rest[at + 1] ?? "";
  const before = rest[at - 1] ?? "";
  if (/^(?:steaks?|roasts?|chops?)$/i.test(next)) {
    // "Beef, flank, steak"
    cut = `${cut} ${next}`;
    left = without(left, at);
  } else if (
    /^(?:steaks?|roasts?|chops?|ribs?)$/i.test(cut) &&
    isKind(before)
  ) {
    // "Beef, round, bottom round, steak": which steak
    cut = `${before} ${cut}`;
    left = without(left, at - 1);
  } else if (isKind(next) && shares(cut, next) && words(next) > words(cut)) {
    // "Beef, round, top round"
    cut = next;
    left = without(left, at);
  }
  if (/^whole$/i.test(cut)) {
    return { name: title(`Whole ${head}`), rest: left };
  }
  return {
    name: title(shares(head, cut) ? cut : `${head} ${cut}`),
    rest: left,
  };
}

// ---------------------------------------------------------------- branded

const PLAIN_PRODUCT =
  /^(?:cookies|crackers|chips|potato chips|tortilla chips|soup|cereal|bread|candy|yogurt|ice cream|sherbet|juice|soda|jelly|jam|preserves|tea|coffee|popcorn|pretzels|granola|salsa|muffins|bagels|buns|rolls)$/i;

/**
 * "MACARONI PRODUCT, SPAGHETTI", "BUMBLE BEE, ALBACORE TUNA": the brand is
 * shown by itself, and the end often repeats the start.
 */
function branded(full: string, brandName: string): SimpleName {
  let text = full;
  const brand = plain(brandName);
  const start = text.indexOf(",");
  if (brand && start > 0 && plain(text.slice(0, start)) === brand) {
    text = text.slice(start + 1).trim() || text;
  }
  // "RASPBERRY YOGURT, RASPBERRY", and "TURKEY, HAM SUB, TURKEY, HAM"
  for (let at = text.indexOf(","); at > 0; at = text.indexOf(",", at + 1)) {
    const before = ` ${plain(text.slice(0, at))} `;
    const after = plain(text.slice(at + 1));
    if (after && before.includes(` ${after} `)) {
      text = text.slice(0, at).trim();
      break;
    }
  }
  const [first = text, ...rest] = splitTop(text);
  // "TURKEY, HAM & SALAMI HOAGIE" is a list, not a name and its details.
  if (
    words(first) < 3 &&
    rest.some((part) => /\s(?:&|and)\s|^(?:&|and)\s/i.test(part))
  ) {
    return { name: title(text), attributes: [] };
  }
  // "COOKIES, CHOCOLATE CHIP"
  if (PLAIN_PRODUCT.test(first) && rest[0] && words(rest[0]) <= 3) {
    return { name: title(`${rest[0]} ${first}`), attributes: rest.slice(1) };
  }
  if (/^(?:enriched )?macaroni product$/i.test(first) && rest[0]) {
    return { name: title(rest[0]), attributes: [first, ...rest.slice(1)] };
  }
  const inName = new Set(plain(first).split(" "));
  return {
    name: title(first),
    attributes: rest.filter((part) =>
      plain(part)
        .split(" ")
        .some((word) => !inName.has(word)),
    ),
  };
}

// ------------------------------------------------------------------ words

/** Splits at commas that aren't inside parentheses. */
function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = "";
  for (const char of text) {
    if (char === "(") depth++;
    if (char === ")") depth = Math.max(0, depth - 1);
    if ((char === "," || char === ";") && depth === 0) {
      parts.push(part);
      part = "";
    } else part += char;
  }
  parts.push(part);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** "drained, or baked" and "egg, cheese, and sausage" belong together. */
function joinLists(parts: string[]): string[] {
  const joined: string[] = [];
  for (const part of parts) {
    const last = joined.length - 1;
    // And "vitamins A, D, E".
    if (last > 0 && (/^(?:and|or) /i.test(part) || /^[A-Z]$/.test(part))) {
      joined[last] = `${joined[last]}, ${part}`;
    } else joined.push(part);
  }
  return joined;
}

const without = (list: string[], index: number) =>
  list.filter((_, i) => i !== index);

const words = (text: string) => text.split(/\s+/).length;

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, " ")
    .trim();

const stem = (word: string) => word.replace(/(?:es|s)$/, "");

/** The kind already says the food: "egg yolk" for eggs. */
function shares(base: string, kind: string): boolean {
  const last = stem(plain(base).split(" ").at(-1) ?? "");
  return (
    last.length > 2 &&
    plain(kind)
      .split(" ")
      .some((word) => stem(word) === last || word.endsWith(last))
  );
}

/** A name in capitals that's short, and not a product: 14" PIZZA. */
function isMaker(text: string): boolean {
  return (
    MAKERS.test(text) || (isBrand(text) && words(text) <= 3 && !/\d/.test(text))
  );
}

/** In capitals, like "McDONALD'S" and "KFC". */
function isBrand(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  const capitals = letters.replace(/[^A-Z]/g, "");
  return letters.length >= 3 && capitals.length / letters.length > 0.8;
}

const SMALL = new Set(
  "a an and as at by de for from in of on or the to with without".split(" "),
);
const KEEP = new Set(["BBQ", "USDA", "IPA", "USA", "UHT", "KFC", "DHA", "ARA"]);

/** Lower case, unless it isn't all capitals. */
function fixCase(text: string): string {
  return isBrand(text) ? title(text) : text;
}

/** "GROUND BEEF & RICE" -> "Ground Beef & Rice" */
function title(text: string): string {
  const shout = isBrand(text);
  return text
    .trim()
    .split(/\s+/)
    .map((word, index, list) => {
      const bare = word.replace(/[^A-Za-z]/g, "");
      if (KEEP.has(bare)) return word;
      if (/^(?:[A-Z]\.){2,}$/.test(word)) return word;
      if (/^Mc[A-Z]/.test(word)) {
        return `Mc${word.charAt(2)}${word.slice(3).toLowerCase()}`;
      }
      const base = shout || isBrand(word) ? word.toLowerCase() : word;
      // "Grade A"
      if (/^[a-d]$/.test(base) && /^grade$/i.test(list[index - 1] ?? "")) {
        return base.toUpperCase();
      }
      if (index > 0 && SMALL.has(base.toLowerCase())) return base.toLowerCase();
      // "s'mores" is S'mores; "all-purpose" is All-Purpose.
      return base.replace(
        /(^|[-/(&"])([a-z])/g,
        (_, before, letter) => `${before}${letter.toUpperCase()}`,
      );
    })
    .join(" ");
}

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);
