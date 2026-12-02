/**
 * Turns what someone said ("I used two eggs, half the milk and threw out the
 * bananas", or "I bought a dozen eggs and 2 cans of beans") into items and
 * amounts. Pure and English-only; it's unit-tested, and the person confirms
 * every line before anything changes.
 *
 * Each clause (split on commas, "and", and where a new amount starts, as in
 * "one steak one soy sauce") is read as
 *   [filler] [verb] [amount] [unit "of"] [article] item [trailing words]
 * When removing, verbs like "finished" or "threw out" mean all of it unless
 * an amount is said; other verbs ("used", "ate") default to one, and the item
 * words are matched against the pantry's own items. When adding, the API
 * matches the words against the catalog and USDA (see readSpokenItems).
 */

import {
  compareQuantity,
  formatQuantity,
  fromThousandths,
  toThousandths,
} from "../decimal";

export interface VoiceItem {
  foodId: string;
  name: string;
  brand?: string;
  /** Quantity in the pantry, as the API sends it ("2.000"). */
  quantity: string;
}

export type VoiceAmount =
  | { kind: "all" }
  | { kind: "half" }
  /** A decimal string with at most 3 decimals ("2", "0.5"). */
  | { kind: "count"; value: string };

export interface VoiceLine {
  id: string;
  /** The clause as heard, for showing next to the match. */
  heard: string;
  /** The words used to find the item. */
  phrase: string;
  amount: VoiceAmount;
  /** The best match in the pantry, or null if nothing matched. */
  foodId: string | null;
  /** Matching items, best first. */
  candidates: string[];
}

// ------------------------------------------------------------ normalizing

function normalize(text: string): string {
  return (
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/['’]/g, "")
      .replace(/(\d),(\d{3})\b/g, "$1$2")
      // A period that isn't a decimal point ends a clause.
      .replace(/(?<!\d)\.|\.(?!\d)/g, ",")
      .replace(/[^a-z0-9.,;/ ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * Splits on commas and "and", but not "one and a half" or "half and half".
 * The separator is captured, to know which clauses an "and" joined.
 */
const SEPARATOR =
  /\s*([,;]|\b(?:and then|and also|then|plus)\b|\band\b(?!(?<=\bhalf and)\s+half\b)(?!\s+(?:a|one|three)\s+(?:half|quarter|quarters)\b))\s*/;

// ---------------------------------------------------------------- amounts

const UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

/** Reads a number at `words[i]`: "3", "1.5", "1/2", "twenty one". */
function readNumber(
  words: string[],
  i: number,
): { value: number; next: number } | null {
  const word = words[i];
  if (word === undefined) return null;
  if (/^\d+(\.\d+)?$/.test(word)) return { value: Number(word), next: i + 1 };
  const fraction = /^(\d+)\/(\d+)$/.exec(word);
  if (fraction && Number(fraction[2]) > 0) {
    return { value: Number(fraction[1]) / Number(fraction[2]), next: i + 1 };
  }
  if (word in TENS) {
    const unit = words[i + 1];
    const ones = unit !== undefined ? UNITS[unit] : undefined;
    return ones !== undefined && ones > 0 && ones < 10
      ? { value: TENS[word]! + ones, next: i + 2 }
      : { value: TENS[word]!, next: i + 1 };
  }
  if (word in UNITS) return { value: UNITS[word]!, next: i + 1 };
  return null;
}

type Parsed = { amount: VoiceAmount; next: number };

const count = (value: number): VoiceAmount => ({
  kind: "count",
  value: String(Math.min(999_999_999, Math.round(value * 1000) / 1000)),
});

/** Reads an amount at the start of `words`, if there is one. */
function readAmount(words: string[]): Parsed | null {
  const [w0, w1, w2] = words;
  const all = (next: number): Parsed => ({ amount: { kind: "all" }, next });

  if (w0 === "all" || w0 === "everything") {
    return all(w1 === "of" ? 2 : 1);
  }
  if ((w0 === "the" && (w1 === "rest" || w1 === "last")) || w0 === "rest") {
    const at = w0 === "the" ? 2 : 1;
    return all(words[at] === "of" ? at + 1 : at);
  }
  if (w0 === "half") {
    if (w1 === "and" && w2 === "half") return null; // the cream
    if ((w1 === "a" || w1 === "an") && w2 === "dozen") {
      return { amount: count(6), next: 3 };
    }
    if (w1 === "dozen") return { amount: count(6), next: 2 };
    if (w1 === "a" || w1 === "an") return { amount: count(0.5), next: 2 };
    return { amount: { kind: "half" }, next: w1 === "of" ? 2 : 1 };
  }
  if (w0 === "a" || w0 === "an" || w0 === "another") {
    if (w1 === "half") return { amount: count(0.5), next: 2 };
    if (w1 === "quarter") return { amount: count(0.25), next: 2 };
    if (w1 === "dozen") return { amount: count(12), next: 2 };
    if (w1 === "couple") return { amount: count(2), next: 2 };
    if (w1 === "pair") return { amount: count(2), next: 2 };
    return { amount: count(1), next: 1 };
  }
  if (w0 === "quarter") return { amount: count(0.25), next: 1 };
  if (w0 === "couple") return { amount: count(2), next: 1 };

  const number = readNumber(words, 0);
  if (!number) return null;
  let { value, next } = number;
  // "one and a half", "two and three quarters"
  if (words[next] === "and") {
    const [a, b] = [words[next + 1], words[next + 2]];
    if ((a === "a" || a === "one") && b === "half") {
      value += 0.5;
      next += 3;
    } else if ((a === "a" || a === "one") && b === "quarter") {
      value += 0.25;
      next += 3;
    } else if (a === "three" && b === "quarters") {
      value += 0.75;
      next += 3;
    }
  }
  if (words[next] === "dozen") {
    value *= 12;
    next += 1;
  }
  return { amount: count(value), next };
}

// ------------------------------------------------------------- the clause

/** Leading words that don't change the meaning. */
const FILLER =
  /^(?:ok(?:ay)?|um+|uh+|so|well|hey|please|just|also|then|and|actually|i|im|we|were|weve|ive|i have|we have|have|has|can you|could you|i need to|we need to|need to|i want to|want to|lets|go ahead and|grabbed|grab)\b\s*/;

/** Verbs meaning "all of it" unless an amount is said. */
const ALL_VERB =
  /^(?:finished(?: off)?|finish(?: off)?|used up|use up|ate up|polished off|ran out of|run out of|are out of|out of|threw (?:out|away)|throw (?:out|away)|thrown (?:out|away)|tossed(?: out)?|toss(?: out)?|trashed|trash|dumped|dump|got rid of|get rid of|removed|remove|deleted|delete|emptied|empty|cleared|clear)\b\s*/;

/** Verbs that default to one. */
const USE_VERB =
  /^(?:used|use|using|ate|eat|eaten|eating|drank|drink|drunk|cooked(?: with)?|cook(?: with)?|baked with|made|had|consumed|consume|took(?: out)?|take(?: out)?|opened|open)\b\s*/;

/** Verbs for adding to the pantry. */
const ADD_VERB =
  /^(?:bought|buy|buying|purchased|purchase|got|get|getting|picked up|pick up|added|add|adding|put(?: away| in)?|restocked|restock|stocked up on|stock up on|brought home|bring home|there (?:are|is))\b\s*/;

/** Trailing words meaning "all of it". */
const ALL_TAIL =
  /\s*\b(?:all of (?:it|them)|completely|entirely|(?:is|are|was|were)?\s*(?:all )?(?:gone|finished|done|empty|used up)|ran out|is out)\s*$/;

/** Trailing words that don't name the item. */
const TAIL =
  /\s*\b(?:(?:from|in|into|to|out of|off) (?:the|my|our) (?:pantry|fridge|refrigerator|freezer|kitchen|list|shelf|cupboard|cabinet)|(?:at|from) the (?:grocery store|store|market|supermarket)|please|today|tonight|this (?:morning|afternoon|evening)|yesterday|too|as well|already|now|for (?:breakfast|lunch|dinner))\s*$/;

const ARTICLE = /^(?:the|my|our|some|of|those|that|these|this|more|other)\b\s*/;

/** Container and measure words: "2 cans of beans" is 2 of beans. */
const UNIT =
  /^(?:cans?|bottles?|box(?:es)?|bags?|packs?|packages?|packets?|jars?|cartons?|containers?|tubs?|loaf|loaves|bunch(?:es)?|heads?|pieces?|slices?|sticks?|cups?|gallons?|quarts?|pints?|liters?|litres?|pounds?|lbs?|ounces?|oz|sleeves?|rolls?|bars?|dozens?)\b\s*(?:of\b\s*)?/;

/** Numbers that are part of a name: "7 up", "five spice", "two percent". */
const NUMBER_NAME =
  /^(?:up|spice|grain|bean|beans|percent|layer|minute|alarm|cheese blend|in one|in 1)\b/;

/** Words after which "a" doesn't start a new item ("half a", "cup of a"). */
const NOT_BEFORE_A = new Set([
  "of",
  "half",
  "and",
  "quarter",
  "about",
  "per",
  "than",
  "as",
  "like",
  "for",
  "with",
  "such",
]);

const isUnitWord = (word: string) => UNIT.test(word) && !word.replace(UNIT, "");

/**
 * Where a new item starts in `words` (an item's words, after its amount),
 * or -1: at a number or "half" ("steak one soy sauce"), or, when the clause began
 * with an amount, at "a" or "an" ("a bag of chips a jar of salsa"). Only if
 * an item's name follows, not just a unit ("milk two gallons").
 */
function nextItemStart(words: string[], listing: boolean): number {
  for (let j = 1; j < words.length; j++) {
    const word = words[j]!;
    const before = words[j - 1]!;
    let after: number;
    if (word === "half") {
      // "… one milk half the bananas", but not "half and half".
      if (NOT_BEFORE_A.has(before) || words[j + 1] === "and") continue;
      after = j + 1;
    } else if (word === "a" || word === "an") {
      if (!listing || NOT_BEFORE_A.has(before) || words[j + 1] === "la") {
        continue;
      }
      after = j + 1;
    } else {
      // Not the second half of "twenty one" or "1 1/2".
      if (readNumber([before], 0)) continue;
      const number = readNumber(words, j);
      if (!number) continue;
      after = number.next;
      if (words[after] === "and" || words[after] === "dozen") continue;
      if (NUMBER_NAME.test(words.slice(after).join(" "))) continue;
    }
    const rest = words.slice(after);
    if (rest.some((w) => !isUnitWord(w) && !readNumber([w], 0) && w !== "of")) {
      return j;
    }
  }
  return -1;
}

function stripRepeated(text: string, pattern: RegExp): string {
  let current = text;
  for (;;) {
    const next = current.replace(pattern, "");
    if (next === current) return current;
    current = next;
  }
}

/** One item as said, before it's matched to a food. */
export interface SpokenItem {
  /** The clause as heard. */
  heard: string;
  /** The words naming the item. */
  phrase: string;
  amount: VoiceAmount;
  /** An amount or verb was said (so it starts a new item, not "… and cheese"). */
  explicit: boolean;
  /** "and" joined it to the clause before. */
  afterAnd: boolean;
  /** What the verb says: adding ("bought") or removing ("used"). */
  intent: "add" | "remove" | null;
}

type Clause = SpokenItem;

/** A clause, split where new items start. */
function readClauses(raw: string, afterAnd: boolean): Clause[] {
  const heard = raw.trim();
  const clause = readClause(heard, afterAnd);
  if (!clause) return [];
  if (clause.restStart === -1) return [stripRest(clause)];
  // The rest of what was heard, from where the next item starts.
  const at = heard.lastIndexOf(` ${clause.rest} `.trimEnd());
  const first = at > 0 ? heard.slice(0, at).trim() : heard;
  const rest = at > 0 ? heard.slice(at).trim() : clause.rest;
  const head = readClause(first, afterAnd);
  return [
    ...(head ? [stripRest(head)] : []),
    ...readClauses(rest, false).map((next) => ({
      ...next,
      explicit: true,
      // "Used one egg one milk": the verb goes with both.
      intent: next.intent ?? clause.intent,
    })),
  ];
}

function stripRest({ rest: _rest, restStart: _start, ...clause }: RawClause) {
  return clause;
}

type RawClause = Clause & {
  /** The words from where another item starts, if one does. */
  rest: string;
  restStart: number;
};

function readClause(raw: string, afterAnd: boolean): RawClause | null {
  const heard = raw.trim();
  let text = heard;
  let allHint = false;
  let explicit = false;
  let intent: SpokenItem["intent"] = null;

  // Leading filler and verbs, in any order ("ok so I just finished ...").
  for (;;) {
    const before = text;
    text = text.replace(FILLER, "");
    if (ALL_VERB.test(text)) {
      text = text.replace(ALL_VERB, "");
      allHint = true;
      explicit = true;
      intent = "remove";
    } else if (USE_VERB.test(text)) {
      text = text.replace(USE_VERB, "");
      explicit = true;
      intent = "remove";
    } else if (ADD_VERB.test(text)) {
      text = text.replace(ADD_VERB, "");
      explicit = true;
      intent = "add";
    }
    if (text === before) break;
  }

  // Trailing words.
  for (;;) {
    const before = text;
    text = text.replace(TAIL, "");
    if (ALL_TAIL.test(text)) {
      text = text.replace(ALL_TAIL, "");
      allHint = true;
    }
    if (text === before) break;
  }

  let words = text.split(" ").filter(Boolean);
  let amount: VoiceAmount | null = null;
  const lead = readAmount(words);
  if (lead) {
    amount = lead.amount;
    words = words.slice(lead.next);
    explicit = true;
  }
  const restStart = nextItemStart(words, lead !== null);
  const rest = restStart === -1 ? "" : words.slice(restStart).join(" ");
  if (restStart !== -1) {
    words = words.slice(0, restStart);
  } else if (!lead) {
    // "eggs, two" / "milk all"
    const last = words.length > 1 ? words[words.length - 1] : undefined;
    const tail = last !== undefined ? readNumber([last], 0) : null;
    if (tail && last !== "one") {
      amount = count(tail.value);
      words = words.slice(0, -1);
    } else if (last === "all") {
      amount = { kind: "all" };
      words = words.slice(0, -1);
    }
  }

  let phrase = stripRepeated(words.join(" "), ARTICLE);
  const withoutUnit = phrase.replace(UNIT, "");
  if (withoutUnit.trim()) phrase = stripRepeated(withoutUnit, ARTICLE);
  phrase = phrase.trim();
  if (!phrase) return null;

  return {
    heard,
    phrase,
    amount: amount ?? (allHint ? { kind: "all" } : count(1)),
    explicit,
    afterAnd,
    intent,
    rest,
    restStart,
  };
}

/** The items in what was said, in order (nothing joined or matched yet). */
export function readSpokenItems(text: string): SpokenItem[] {
  // [clause, separator, clause, separator, …]
  const parts = normalize(text).split(SEPARATOR);
  const items: SpokenItem[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const separator = i > 0 ? parts[i - 1] : undefined;
    items.push(...readClauses(parts[i] ?? "", separator === "and"));
  }
  return items;
}

/**
 * Whether the words sound like adding or removing, going by the verbs
 * ("bought" vs "used"); null when there's no verb or it's mixed.
 */
export function spokenIntent(items: SpokenItem[]): "add" | "remove" | null {
  const intents = new Set(items.map((item) => item.intent).filter(Boolean));
  return intents.size === 1 ? ([...intents][0] ?? null) : null;
}

/** The amount to add: "all" or "half" of something new means one, or half. */
export function amountToAdd(amount: VoiceAmount): string {
  if (amount.kind === "count") return amount.value;
  return amount.kind === "half" ? "0.5" : "1";
}

// --------------------------------------------------------------- matching

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "of",
  "my",
  "our",
  "some",
  "with",
  "in",
  "and",
  "or",
  "for",
  "to",
  "on",
]);

/** A rough singular form, applied the same way to what was said and to names. */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(?:ches|shes|sses|xes|zes|oes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) {
    return word.slice(0, -1);
  }
  return word;
}

function tokens(text: string): string[] {
  return normalize(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !STOP_WORDS.has(word))
    .map(stem);
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

/** How well a spoken word matches a word of an item's name (0 to 1). */
function wordMatch(said: string, name: string): number {
  if (said === name) return 1;
  if (said.length >= 3 && name.startsWith(said)) return 0.9; // "mac" ~ "macaroni"
  if (name.length >= 4 && said.startsWith(name)) return 0.8;
  const shorter = Math.min(said.length, name.length);
  if (shorter >= 4) {
    const distance = editDistance(said, name);
    if (distance === 1) return 0.8; // "chedder" ~ "cheddar"
    if (distance === 2 && shorter >= 7) return 0.7;
  }
  return 0;
}

interface Scored {
  foodId: string;
  score: number;
  nameLength: number;
}

function scoreItem(said: string[], item: VoiceItem): Scored | null {
  // The first part of the name is what it is ("Bananas, raw" -> bananas).
  const head = tokens(item.name.split(",")[0] ?? item.name);
  const all = [...tokens(item.name), ...tokens(item.brand ?? "")];
  if (!said.length || !all.length) return null;

  const best = (word: string) =>
    Math.max(0, ...all.map((name) => wordMatch(word, name)));
  const coverage =
    said.reduce((sum, word) => sum + best(word), 0) / said.length;
  if (coverage < 0.5) return null;
  const wasSaid = (name: string) =>
    said.some((word) => wordMatch(word, name) >= 0.7);
  const headCoverage = head.length
    ? head.filter(wasSaid).length / head.length
    : 0;
  // English names end with the noun: "Large Eggs" is eggs, "Egg Noodles" isn't.
  const noun = head[head.length - 1];
  const nounMatch = noun !== undefined && wasSaid(noun) ? 1 : 0;

  return {
    foodId: item.foodId,
    score: 0.7 * coverage + 0.2 * headCoverage + 0.1 * nounMatch,
    nameLength: item.name.length,
  };
}

/** Pantry items matching `phrase`, best first. */
export function matchItems(phrase: string, items: VoiceItem[]): Scored[] {
  const said = tokens(phrase);
  return items
    .map((item) => scoreItem(said, item))
    .filter((scored): scored is Scored => scored !== null)
    .sort((a, b) => b.score - a.score || a.nameLength - b.nameLength);
}

// ------------------------------------------------------------------ parse

/** Combines two amounts said for the same item. */
function addAmounts(
  a: VoiceAmount,
  b: VoiceAmount,
  quantity: string,
): VoiceAmount {
  if (a.kind === "all" || b.kind === "all") return { kind: "all" };
  const value = (amount: VoiceAmount) =>
    amount.kind === "count"
      ? toThousandths(amount.value)
      : toThousandths(quantity) / 2n;
  return {
    kind: "count",
    value: formatQuantity(fromThousandths(value(a) + value(b))),
  };
}

export function parseVoiceCommand(
  text: string,
  items: VoiceItem[],
): VoiceLine[] {
  const clauses: Clause[] = [];
  for (const clause of readSpokenItems(text)) {
    const previous = clauses[clauses.length - 1];
    // "mac and cheese": join an "and" that split one item's name, when the
    // joined words match better than either half.
    if (previous && clause.afterAnd && !clause.explicit) {
      const joinedPhrase = `${previous.phrase} and ${clause.phrase}`;
      const joined = matchItems(joinedPhrase, items)[0]?.score ?? 0;
      const left = matchItems(previous.phrase, items)[0]?.score ?? 0;
      const right = matchItems(clause.phrase, items)[0]?.score ?? 0;
      if (joined > Math.max(left, right)) {
        clauses[clauses.length - 1] = {
          ...previous,
          heard: `${previous.heard} and ${clause.heard}`,
          phrase: joinedPhrase,
        };
        continue;
      }
    }
    clauses.push(clause);
  }

  const lines: VoiceLine[] = [];
  const byFood = new Map<string, VoiceLine>();
  for (const clause of clauses) {
    const matches = matchItems(clause.phrase, items);
    const foodId = matches[0]?.foodId ?? null;
    const existing = foodId ? byFood.get(foodId) : undefined;
    if (existing && foodId) {
      const quantity =
        items.find((item) => item.foodId === foodId)?.quantity ?? "0";
      existing.amount = addAmounts(existing.amount, clause.amount, quantity);
      existing.heard = `${existing.heard}, ${clause.heard}`;
      continue;
    }
    const line: VoiceLine = {
      id: `line-${lines.length}`,
      heard: clause.heard,
      phrase: clause.phrase,
      amount: clause.amount,
      foodId,
      candidates: matches.map((match) => match.foodId),
    };
    lines.push(line);
    if (foodId) byFood.set(foodId, line);
  }
  return lines;
}

/**
 * The concrete change for an item with `quantity` in the pantry: all of it
 * (remove the item), or `value` to use. Asking for as much as there is, or
 * more, means all of it.
 */
export function resolveAmount(
  amount: VoiceAmount,
  quantity: string,
): { all: boolean; value: string } {
  const everything = { all: true, value: formatQuantity(quantity) };
  if (amount.kind === "all") return everything;
  if (amount.kind === "half") {
    const half = toThousandths(quantity) / 2n;
    // Too little left to halve: use it up.
    return half > 0n
      ? { all: false, value: formatQuantity(fromThousandths(half)) }
      : everything;
  }
  if (compareQuantity(amount.value, quantity) >= 0) return everything;
  return { all: false, value: amount.value };
}
