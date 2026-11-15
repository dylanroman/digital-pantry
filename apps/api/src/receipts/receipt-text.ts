/**
 * Receipt line text: a stable key for remembering confirmed matches, and an
 * expansion of common grocery-receipt abbreviations for searching
 * ("GV WHL MLK GAL" -> "great value whole milk").
 */

export const MAX_LINE_KEY_LENGTH = 100;

/** Two-word abbreviations, checked before single words. */
const PHRASES: Record<string, string> = {
  "SMPL TRTH": "simple truth",
  "SIMPLE TRTH": "simple truth",
  "PRVT SEL": "private selection",
  "PRV SEL": "private selection",
  "SR CRM": "sour cream",
  "HVY CRM": "heavy cream",
  "ICE CRM": "ice cream",
  "CRM CHS": "cream cheese",
  "PNT BTR": "peanut butter",
  "OR JC": "orange juice",
  "TRL MX": "trail mix",
  "GRN BN": "green beans",
  "GRK YGT": "greek yogurt",
};

const WORDS: Record<string, string> = {
  // Store brands
  GV: "great value",
  KRO: "kroger",
  KRGR: "kroger",
  SMPL: "simple",
  TRTH: "truth",
  PS: "private selection",
  GG: "good & gather",
  KS: "kirkland signature",
  TJ: "trader joe's",
  TJS: "trader joe's",
  // Dairy and eggs
  MLK: "milk",
  MLK2: "2% milk",
  WHL: "whole",
  WHOL: "whole",
  RF: "reduced fat",
  LF: "low fat",
  FF: "fat free",
  NF: "nonfat",
  SKM: "skim",
  CHS: "cheese",
  CHSE: "cheese",
  CHED: "cheddar",
  CHDR: "cheddar",
  MOZZ: "mozzarella",
  MOZ: "mozzarella",
  PARM: "parmesan",
  AMER: "american",
  SHRD: "shredded",
  SHRED: "shredded",
  SLCD: "sliced",
  SLC: "sliced",
  BTR: "butter",
  BUTR: "butter",
  MARG: "margarine",
  CRM: "cream",
  CRMR: "creamer",
  WHPG: "whipping",
  YGT: "yogurt",
  YGRT: "yogurt",
  YOG: "yogurt",
  GRK: "greek",
  EGG: "eggs",
  LG: "large",
  LRG: "large",
  XL: "extra large",
  BRWN: "brown",
  // Meat and seafood
  CHKN: "chicken",
  CKN: "chicken",
  CHIX: "chicken",
  BRST: "breast",
  THGH: "thigh",
  BNLS: "boneless",
  SKNLS: "skinless",
  GRND: "ground",
  GRD: "ground",
  BF: "beef",
  TRKY: "turkey",
  TKY: "turkey",
  PRK: "pork",
  BCN: "bacon",
  SSG: "sausage",
  SAUS: "sausage",
  SLMN: "salmon",
  SHRMP: "shrimp",
  // Produce
  BAN: "banana",
  BANAN: "bananas",
  APL: "apple",
  APPL: "apple",
  STRWB: "strawberries",
  STRAWB: "strawberries",
  BLUBRY: "blueberries",
  GRP: "grapes",
  LMN: "lemon",
  AVOC: "avocado",
  AVCDO: "avocado",
  TOM: "tomato",
  TMTO: "tomato",
  POT: "potato",
  PTTO: "potato",
  ONIO: "onion",
  ONN: "onion",
  LETT: "lettuce",
  LTC: "lettuce",
  BROC: "broccoli",
  BRCLI: "broccoli",
  CARR: "carrots",
  CRT: "carrots",
  SPNCH: "spinach",
  CUKE: "cucumber",
  PPR: "pepper",
  MSHRM: "mushrooms",
  GRLC: "garlic",
  ORG: "organic",
  ORGNC: "organic",
  // Pantry
  CRL: "cereal",
  CRLS: "cereal",
  OATML: "oatmeal",
  GRNLA: "granola",
  CKY: "cookies",
  CKIE: "cookies",
  CRKR: "crackers",
  CRKRS: "crackers",
  CHP: "chips",
  CHPS: "chips",
  TORT: "tortillas",
  TRTLA: "tortillas",
  PSTA: "pasta",
  SPAG: "spaghetti",
  SPGTI: "spaghetti",
  SCE: "sauce",
  SAUC: "sauce",
  MAC: "macaroni",
  RCE: "rice",
  BNS: "beans",
  BLK: "black",
  PNT: "peanut",
  PNUT: "peanut",
  JLY: "jelly",
  HNY: "honey",
  SYRP: "syrup",
  SGR: "sugar",
  FLR: "flour",
  OLV: "olive",
  VEG: "vegetable",
  BRTH: "broth",
  FRZ: "frozen",
  FRZN: "frozen",
  PZA: "pizza",
  PIZ: "pizza",
  CHOC: "chocolate",
  VAN: "vanilla",
  VNLA: "vanilla",
  STRW: "strawberry",
  SDA: "soda",
  WTR: "water",
  SPRKL: "sparkling",
  COF: "coffee",
  COFF: "coffee",
  ALMD: "almond",
  ALMND: "almond",
  CSHW: "cashews",
  CRN: "corn",
  GRN: "green",
  SWT: "sweet",
  ORIG: "original",
  NATRL: "natural",
  UNSWT: "unsweetened",
  DRSG: "dressing",
  DRSNG: "dressing",
  KTCHP: "ketchup",
  MAYO: "mayonnaise",
  PCKL: "pickles",
  HUMM: "hummus",
  GUAC: "guacamole",
  BRD: "bread",
  SRDGH: "sourdough",
  WW: "whole wheat",
  BGL: "bagels",
  MFFN: "muffins",
  WFL: "waffles",
  PNCK: "pancake",
  JC: "juice",
  JCE: "juice",
  OJ: "orange juice",
  AJ: "apple juice",
  CRAN: "cranberry",
  CKTL: "cocktail",
};

const PRICE = /-?\$?\d+\.\d{2}\b/;
const PRICE_GLOBAL = new RegExp(PRICE.source, "g");

/**
 * Sizes, counts and units: "GAL", "12OZ", "2LB", "6CT", "1/2". "0Z" is OCR
 * reading OZ as zero-Z ("120Z" is 12 OZ).
 */
const SIZE_TOKEN =
  /^(\d+(\.\d+)?|\d+\/\d+)?(OZ|0Z|FZ|FLOZ|LB|LBS|CT|PK|PCK|EA|GAL|HG|QT|PT|ML|L|LTR|KG|G|DZ)$/;

/**
 * Uppercase words; drops punctuation, long item codes (barcodes, SKUs),
 * prices and sizes' punctuation. null when nothing is left.
 */
export function receiptLineKey(text: string): string | null {
  const hasPrice = PRICE.test(text);
  const words = text
    .toUpperCase()
    .replace(PRICE_GLOBAL, " ")
    .replace(/[^A-Z0-9%&/]+/g, " ")
    .split(" ")
    .filter((word) => word && !/^\d{5,}$/.test(word)); // item codes
  // Tax flags after a price ("3.48 F", "2.99 T N").
  while (hasPrice && words.length > 1 && /^[A-Z]$/.test(words.at(-1)!)) {
    words.pop();
  }
  const key = words.join(" ").slice(0, MAX_LINE_KEY_LENGTH).trim();
  return key || null;
}

/** Search text for a receipt line, with abbreviations expanded. */
export function expandReceiptText(text: string): string {
  const key = receiptLineKey(text);
  if (!key) return "";
  const words = key.split(" ");
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const pair = `${words[i]} ${words[i + 1] ?? ""}`;
    if (PHRASES[pair]) {
      out.push(PHRASES[pair]);
      i++;
      continue;
    }
    const word = words[i];
    if (SIZE_TOKEN.test(word)) continue;
    out.push(WORDS[word] ?? word.toLowerCase());
  }
  return out.join(" ");
}
