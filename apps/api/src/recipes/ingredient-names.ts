/**
 * Matches food names ("Cheese, cheddar, sharp", "LARGE GRADE A EGGS") to
 * ingredient names ("cheddar cheese", "egg"). Pure and English-only.
 */

/** Words that describe a food without changing which one it is. */
const FORMS = new Set(
  `fresh freshly frozen raw cooked canned dried whole large medium small extra
  jumbo mini baby organic natural unsalted salted sweetened unsweetened plain
  original classic chopped sliced slice diced minced shredded grated crushed
  ground powdered cubed block bag can jar bottle box pack package carton bunch
  head piece boneless skinless lean grade a aa free range cage fat reduced low
  nonfat lowfat skim 2 1 percent creamy crunchy smooth pitted peeled seedless
  ripe pure virgin light dark thick thin cut style finely coarsely coarse fine
  breast thigh leg wing drumstick fillet filet tenderloin loin strip chunk
  steak chop stick pod sprig stalk floret wedge half with without of the in
  and or to vitamin d added enriched bleached unbleached all purpose kosher
  iodized uncooked ready eat oz lb pound ounce gallon gal ct count size value
  premium brand quality select fancy gourmet homemade store bought softened
  melted toasted roasted rigate rigati long grain short sea style flavored
  instant quick old fashioned sharp mild thawed peel skin on low sodium no`.split(
    /\s+/,
  ),
);

/** A specific kind also counts as the plain one: cheddar cheese is cheese. */
const GENERAL = new Set([
  "cheese",
  "vinegar",
  "rice",
  "onion",
  "flour",
  "sugar",
  "bread",
  "tomato",
  "mushroom",
  "apple",
  "potato",
  "lettuce",
  "pasta",
  "wine",
  "beer",
  "broth",
  "stock",
  "mustard",
  "beef",
  "chicken",
  "pork",
  "turkey",
  "lamb",
  "bean",
  "lentil",
  "cabbage",
  "squash",
  "chocolate",
  "nut",
  "noodle",
  "honey",
  "yogurt",
  "sausage",
  "bacon",
  "ham",
]);
/** Kinds whose names don't say what they're a kind of. */
const KIND_OF = new Map(
  Object.entries({
    pasta:
      "spaghetti macaroni penne linguine fettuccine rigatoni ziti farfalle fusilli rotini orzo angel_hair",
    cheese:
      "mozzarella parmesan cheddar feta gouda swiss provolone gruyere brie monterey_jack pepper_jack colby asiago romano ricotta",
    oat: "rolled_oat quick_oat steel_cut_oat oatmeal",
    lettuce: "romaine",
    stock:
      "chicken_broth beef_broth vegetable_broth chicken_stock beef_stock vegetable_stock",
  }).flatMap(([general, kinds]) =>
    kinds.split(" ").map((kind) => [kind.replace(/_/g, " "), general] as const),
  ),
);
const NOT_GENERAL = new Set([
  "sweet potato",
  "cream cheese",
  "green bean",
  "coffee bean",
  "vanilla bean",
  "cocoa bean",
  "jelly bean",
  "rice noodle",
  "brown sugar",
  "powdered sugar",
  "icing sugar",
  "confectioner sugar",
  "rice flour",
  "corn flour",
  "almond flour",
  "coconut flour",
  "chickpea flour",
  "coconut sugar",
  "palm sugar",
  "white chocolate",
  "summer squash",
]);

export function singular(word: string): string {
  if (word.length <= 3) return word;
  if (/(ss|us|is)$/.test(word)) return word;
  if (/ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(leaves|loaves|halves)$/.test(word)) return `${word.slice(0, -3)}f`;
  if (/(oes|ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  if (/s$/.test(word)) return word.slice(0, -1);
  return word;
}

export function words(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]s?\b/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((word) => word !== "" && !/^\d+$/.test(word))
    .map(singular);
}

/** How an alias is stored: "Eggs" and "egg" are the same one. */
export const aliasKey = (text: string): string => words(text).join(" ");

export class IngredientMatcher {
  private longest = 1;

  /** `aliases`: alias key -> ingredient id. */
  constructor(private readonly aliases: ReadonlyMap<string, string>) {
    for (const alias of aliases.keys()) {
      this.longest = Math.max(this.longest, alias.split(" ").length);
    }
  }

  /** How many names it knows. */
  get size(): number {
    return this.aliases.size;
  }

  /** The ingredients a food counts as; empty when it isn't recognized. */
  match(name: string): string[] {
    const segments = name
      .replace(/\([^)]*\)/g, " ")
      .split(/[,;]/)
      .map(words)
      .filter((segment) => segment.length > 0);
    const [first, ...rest] = segments;
    if (!first) return [];
    const found = new Set<string>();
    let base = this.ending(first);
    // "GREAT VALUE, SPAGHETTI": the brand came first.
    if (!base) {
      for (const other of rest) base ??= this.ending(other);
    }
    if (base) this.add(found, base);
    // "Beans, black" is black beans; "Oil, olive" is olive oil.
    for (const other of rest.slice(0, 3)) {
      const joined = this.ending([...other, ...first]);
      if (joined && joined.split(" ").length > (base?.split(" ").length ?? 0)) {
        this.add(found, joined);
      }
    }
    return [...found];
  }

  /** The longest alias at the end of the words, ignoring describing words. */
  private ending(all: string[]): string | null {
    // As written first, so "ground beef" isn't reduced to "beef".
    const bare = all.filter((word) => !FORMS.has(word));
    for (const list of bare.length ? [all, trimEnd(all), bare] : [all]) {
      for (let n = Math.min(this.longest, list.length); n > 0; n--) {
        const key = list.slice(-n).join(" ");
        // A describing word alone ("ground") isn't an ingredient.
        if (n === 1 && FORMS.has(key) && bare.length) continue;
        if (this.aliases.has(key) || this.knownKind(key)) return key;
      }
    }
    return null;
  }

  private knownKind(key: string): boolean {
    const general = KIND_OF.get(key);
    return general !== undefined && this.aliases.has(general);
  }

  private add(found: Set<string>, key: string): void {
    const id = this.aliases.get(key);
    if (id) found.add(id);
    const head = key.split(" ").at(-1) ?? "";
    const plain =
      KIND_OF.get(key) ??
      (head !== key && GENERAL.has(head) && !NOT_GENERAL.has(key)
        ? head
        : null);
    const general = plain ? this.aliases.get(plain) : undefined;
    if (general) found.add(general);
  }
}

/** Drops describing words from the end only: "chicken breast" -> "chicken". */
function trimEnd(all: string[]): string[] {
  let end = all.length;
  while (end > 1 && FORMS.has(all[end - 1] ?? "")) end--;
  return all.slice(0, end);
}
