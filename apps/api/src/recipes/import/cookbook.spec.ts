import {
  checkRecipe,
  type IssueCode,
  markDuplicates,
  NEEDS_APPROVAL,
} from "./checks.js";
import { readCookbook, type WikiPage } from "./cookbook.js";
import { plainText, templateParams } from "./wikitext.js";

let nextId = 1;
const page = (title: string, text: string, redirect = false): WikiPage => ({
  pageId: nextId,
  revisionId: 1000 + nextId++,
  title,
  redirect,
  text,
});
const ingredient = (title: string) =>
  page(title, "{{Ingredient summary}}{{ingredient}}");

const BASICS = [
  ...[
    "Egg",
    "Butter",
    "Flour",
    "Sugar",
    "Salt",
    "Chicken",
    "Beef",
    "Tomato",
    "Onion",
    "Milk",
    "Jelly",
    "Jam",
    "Rice",
    "Cabbage",
    "Vinegar",
    "Cream",
  ].map(ingredient),
  page("Eggs", "#REDIRECT [[Cookbook:Egg]]", true),
  page("Cup", "{{unit}}"),
  page("Chopping", "{{technique}}"),
  page("Knife", "[[Category:Cookbook equipment]]"),
];

const recipe = (
  ingredients: string,
  steps: string,
  { title = "Dish", extra = "" } = {},
) =>
  page(
    title,
    `{{recipesummary\n| Servings = 4\n| Time = 1 [[Cookbook:Hour|hour]]\n}}{{recipe}}
'''A dish''' from somewhere.

==Ingredients==
${ingredients}

==Procedure==
${steps}
${extra}`,
  );

const LONG =
  "Stir everything together well in a large bowl until it is smooth, then let it stand for a few minutes before you go on with the rest of it.\n# Taste the mixture, season it as you like it, and put it on a warm plate with the other things you are serving.";
const read = (...pages: WikiPage[]) => readCookbook([...BASICS, ...pages]);
const only = (p: WikiPage) => read(p).recipes[0];
const allCodes = (
  ingredients: string,
  steps: string,
  options?: { title?: string; extra?: string },
): IssueCode[] => [
  ...new Set(
    checkRecipe(only(recipe(ingredients, steps, options))).issues.map(
      (issue) => issue.code,
    ),
  ),
];
/** Without the one that all raw meat and fish get. */
const codes = (...args: Parameters<typeof allCodes>): IssueCode[] =>
  allCodes(...args).filter((code) => code !== NEEDS_APPROVAL);
const THREE =
  "* 1 [[Cookbook:Onion|onion]]\n* 2 [[Cookbook:Tomato|tomatoes]]\n* [[Cookbook:Salt|salt]]";

describe("wikitext", () => {
  it.each([
    ["1 [[Cookbook:Cup|cup]] '''hot''' [[Cookbook:Milk]]", "1 cup hot Milk"],
    ["{{convert|5|cm|in}} thick", "5 cm thick"],
    ["bake at {{convert|350|F|C}}<ref>x</ref>", "bake at 350 °F"],
    ["{{frac|1|2}} cup&nbsp;&frac14;<!-- no -->", "1/2 cup ¼"],
    ["[https://x.test a site] <small>b</small>", "a site b"],
  ])("%s", (markup, text) => {
    expect(plainText(markup)).toBe(text);
  });

  it("reads template parameters with links in them", () => {
    expect(
      templateParams(
        "{{Recipe summary\n|A=[[x|y]]\n|b = 2\n}} text",
        /recipe/i,
      ),
    ).toEqual({ a: "[[x|y]]", b: "2" });
  });
});

describe("readCookbook", () => {
  it("reads a recipe's details, ingredients and steps", () => {
    const parsed = only(
      recipe(
        `* 2 [[Cookbook:Cup|cups]] [[Cookbook:Flour|flour]], [[Cookbook:Chopping|chopped]]
* 3 [[Cookbook:Eggs|eggs]]
* [[Cookbook:Jelly|Jelly]] or [[Cookbook:Jam|jam]]
* 1 [[Cookbook:Egg|egg]], beaten with [[Cookbook:Milk|milk]]
* 1 cup chopped onion
* [[Cookbook:Butter|Butter]] (optional)
* Topping
** 1 cup [[Cookbook:Sugar|sugar]]`,
        "# Mix.\n#: Well.\n===Later===\n# Bake.",
        { extra: "==Warnings==\n* Hot!" },
      ),
    );
    expect(parsed).toMatchObject({
      title: "Dish",
      description: "A dish from somewhere.",
      servings: "4",
      time: "1 hour",
    });
    expect(parsed.lines.map((l) => [l.kind, l.text, l.ingredients])).toEqual([
      ["INGREDIENT", "2 cups flour, chopped", ["Flour"]],
      ["INGREDIENT", "3 eggs", ["Egg"]],
      ["INGREDIENT", "Jelly or jam", ["Jelly", "Jam"]],
      ["INGREDIENT", "1 egg, beaten with milk", ["Egg"]],
      ["INGREDIENT", "1 cup chopped onion", []],
      ["OPTIONAL_INGREDIENT", "Butter (optional)", ["Butter"]],
      ["INGREDIENT_HEADING", "Topping", []],
      ["INGREDIENT", "1 cup sugar", ["Sugar"]],
      ["STEP", "Mix. Well.", []],
      ["STEP_HEADING", "Later", []],
      ["STEP", "Bake.", []],
      ["WARNING", "Hot!", []],
    ]);
  });

  it("recognizes words that aren't linked, from other recipes' links", () => {
    const book = read(
      recipe("* 1 cup chopped onion", "# x"),
      recipe("* [[Cookbook:Onion|onion]]", "# x", { title: "Other" }),
    );
    expect(book.recipes[0].lines[0].ingredients).toEqual(["Onion"]);
    expect([...book.ingredients.get("Onion")!]).toContain("onion");
  });

  it("skips redirects, subpages and pages that aren't recipes", () => {
    expect(
      read(
        page("Old", "#REDIRECT [[Cookbook:Dish]] {{recipesummary}}", true),
        page("Dish/Notes", "{{recipesummary}}"),
        page("Article", "no"),
      ).recipes,
    ).toEqual([]);
  });
});

describe("checkRecipe", () => {
  it("passes an ordinary recipe", () => {
    expect(codes(THREE, `# ${LONG}\n# Serve.`)).toEqual([]);
  });

  it.each<[IssueCode, string, string, { title?: string; extra?: string }?]>([
    [
      "FEW_INGREDIENTS",
      "* [[Cookbook:Egg|egg]]",
      `# Boil. ${LONG}\n# Eat.`,
      {},
    ],
    ["FEW_STEPS", THREE, "# Mix.", {}],
    [
      "UNREADABLE",
      `${THREE}\n* {{mystery|1}} [[Cookbook:Rice|rice]]`,
      `# ${LONG}\n# x`,
      {},
    ],
    [
      "UNKNOWN_INGREDIENTS",
      `${THREE}\n* 1 cup unobtainium (optional)`,
      `# ${LONG}\n# x`,
      {},
    ],
    ["INCOMPLETE", THREE, `# ${LONG}\n# x`, { extra: "{{incomplete recipe}}" }],
    ["IMPORTED_TEXT", THREE, `# ${LONG}\n# x`, { extra: "{{1881}}" }],
    [
      "ODD_AMOUNT",
      `${THREE}\n* 2 cups [[Cookbook:Salt|salt]]`,
      `# ${LONG}\n# x`,
      {},
    ],
    ["PRESERVING", THREE, `# ${LONG}\n# Pour into hot jars and seal.`, {}],
    ["PRESERVING", THREE, `# ${LONG}\n# x`, { title: "Tomato Chutney" }],
    ["FERMENTING", THREE, `# ${LONG}\n# Let it ferment for a week.`, {}],
    ["CURING", THREE, `# ${LONG}\n# Rub with curing salt.`, {}],
    ["ALCOHOL_MAKING", THREE, `# ${LONG}\n# Pour into a carboy.`, {}],
    ["HAZARD", THREE, `# ${LONG}\n# Add brandy and ignite it.`, {}],
    [
      "HAZARD",
      `${THREE}\n* 1 cup kidney beans, soaked`,
      `# ${LONG}\n# Boil.`,
      {},
    ],
    ["HAZARD", THREE, `# ${LONG}\n# x`, { title: "Edible Cookie Dough" }],
    ["INFANT_OR_MEDICAL", THREE, `# ${LONG}\n# Good for infants.`, {}],
    [
      "LEFT_OUT",
      THREE,
      `# ${LONG}\n# Leave at room temperature overnight.`,
      {},
    ],
    [
      "NOT_COOKED",
      `${THREE}\n* 1 [[Cookbook:Chicken|chicken]]`,
      `# ${LONG}\n# x`,
      {},
    ],
    [
      "RAW_ANIMAL",
      `${THREE}\n* 2 [[Cookbook:Egg|eggs]]`,
      `# Melt over low heat. ${LONG}\n# Chill.`,
      {},
    ],
    [
      "RAW_ANIMAL",
      `${THREE}\n* 1 lb [[Cookbook:Beef|beef]]`,
      `# Fry. ${LONG}\n# Serve.`,
      { title: "Beef Tartare" },
    ],
    [
      "LOW_TEMPERATURE",
      `${THREE}\n* 1 [[Cookbook:Chicken|chicken]]`,
      `# ${LONG}\n# Roast to an internal temperature of 150°F.`,
      {},
    ],
    [
      "LOW_TEMPERATURE",
      `${THREE}\n* 1 lb [[Cookbook:Beef|chuck]]`,
      `# ${LONG}\n# Grill until medium rare.`,
      {},
    ],
  ])("holds back %s: %s / %s", (code, ingredients, steps, options) => {
    expect(codes(ingredients, steps, options)).toContain(code);
  });

  it.each<[IssueCode, string, string, string]>([
    ["NO_DONENESS", "1 lb [[Cookbook:Beef|beef]]", "Fry it.", "Dish"],
    [
      "RAW_HANDLING",
      "1 [[Cookbook:Chicken|chicken]]",
      "Rinse the chicken. Roast for 2 hours.",
      "Dish",
    ],
    [
      "RAW_HANDLING",
      "1 lb [[Cookbook:Beef|beef]]",
      "Grill until cooked through, brushing with the marinade.",
      "Dish",
    ],
    [
      "RAW_HANDLING",
      "1 lb [[Cookbook:Beef|beef]]",
      "Marinate for 3 hours. Roast until no longer pink.",
      "Dish",
    ],
    [
      "OFFAL_OR_GAME",
      "1 lb [[Cookbook:Beef|beef liver]]",
      "Fry until cooked through.",
      "Dish",
    ],
    ["DEEP_FRYING", "1 [[Cookbook:Rice|rice]] cake", "Deep fry it.", "Dish"],
    ["ALCOHOL", "1 cup [[Cookbook:Vinegar|vodka]]", "Serve.", "Dish"],
    ["HOMEMADE_DAIRY", "1 quart [[Cookbook:Milk|milk]]", "Add rennet.", "Dish"],
    [
      "BAD_TEMPERATURE",
      "1 cup [[Cookbook:Rice|rice]]",
      "Bake at 350°F (220°C).",
      "Dish",
    ],
    [
      "BAD_TEMPERATURE",
      "1 cup [[Cookbook:Rice|rice]]",
      "Bake at 350°C.",
      "Dish",
    ],
    [
      "ODD_AMOUNT",
      "¼ teaspoon (60 ml) [[Cookbook:Sugar|sugar]]",
      "Serve.",
      "Dish",
    ],
    [
      "LEFT_OUT",
      "2 [[Cookbook:Egg|eggs]]",
      "Let the dough dry overnight. Bake.",
      "Biscuits",
    ],
    [
      "LEFT_OUT",
      "1 cup [[Cookbook:Milk|milk]]",
      "Keep at room temperature for 2 hours.",
      "Dish",
    ],
    ["HAZARD", "1 dash of [[Cookbook:Vinegar|tobacco]]", "Serve.", "Dish"],
    [
      "INCOMPLETE",
      "1 cup [[Cookbook:Rice|rice]]",
      "Follow the instructions in the crust recipe.",
      "Dish",
    ],
    [
      "COPIED",
      "1 cup [[Cookbook:Rice|rice]]",
      "Adapted from a famous cookbook.",
      "Dish",
    ],
    ["LANGUAGE", "1 cup [[Cookbook:Rice|rice]]", "Damn good.", "Dish"],
    ["UNSURE", "1 cup [[Cookbook:Rice|rice]]", "I guess you bake it.", "Dish"],
    [
      "VAGUE_AMOUNTS",
      "[[Cookbook:Rice|Rice]]\n* [[Cookbook:Cream|Cream]]\n* [[Cookbook:Butter|Butter]]",
      "Serve.",
      "Dish",
    ],
  ])("strictly holds back %s: %s / %s", (code, line, step, title) => {
    expect(
      codes(`${THREE}\n* ${line}`, `# ${LONG}\n# ${step}`, { title }),
    ).toContain(code);
  });

  it.each([
    ["scotch bonnet peppers", "1 [[Cookbook:Tomato|scotch bonnet]]", "Serve."],
    ["pigeon peas", "1 cup [[Cookbook:Rice|pigeon peas]]", "Serve."],
    ["a right conversion", "2 cups (480 ml) [[Cookbook:Milk|milk]]", "Serve."],
    [
      "matching temperatures",
      "1 cup [[Cookbook:Rice|rice]]",
      "Bake at 350°F (180°C).",
    ],
    [
      "meat that's cooked for long",
      "1 lb [[Cookbook:Beef|beef]]",
      "Simmer for 45 minutes.",
    ],
    [
      "meat cubes, cooked through",
      "1 lb [[Cookbook:Beef|beef cubes]]",
      "Grill until cooked through.",
    ],
  ])("still allows %s", (_case, line, step) => {
    expect(codes(`${THREE}\n* ${line}`, `# ${LONG}\n# ${step}`)).toEqual([]);
  });

  it.each<[string, IssueCode[]]>([
    ["1 [[Cookbook:Chicken|chicken]]", ["MEAT_OR_FISH"]],
    ["1 lb [[Cookbook:Beef|ground beef]]", ["MEAT_OR_FISH"]],
    ["1 lb [[Cookbook:Rice|salmon]]", ["MEAT_OR_FISH"]],
    ["1 cup cooked [[Cookbook:Chicken|chicken]]", []],
    ["1 cup [[Cookbook:Chicken|chicken broth]]", []],
    ["2 [[Cookbook:Egg|eggs]]", []],
  ])("raw meat and fish need approval: %s", (line, expected) => {
    expect(
      allCodes(
        `${THREE}\n* ${line}`,
        `# ${LONG}\n# Bake until cooked through.`,
      ),
    ).toEqual(expected);
  });

  it("holds back ingredients few other recipes call for", () => {
    const parsed = only(
      recipe(`${THREE}\n* 1 cup [[Cookbook:Rice|rice]]`, `# ${LONG}\n# Serve.`),
    );
    const uses = (rice: number) =>
      new Map([
        ["Onion", 9],
        ["Tomato", 9],
        ["Salt", 9],
        ["Rice", rice],
      ]);
    const found = (rice: number) =>
      checkRecipe(parsed, uses(rice)).issues.map((issue) => issue.code);
    expect(found(2)).toEqual(["RARE_INGREDIENT"]);
    expect(found(3)).toEqual([]);
  });

  it("shows temperatures for meat in cubes, not stock cubes", () => {
    const temperatures = (line: string) =>
      checkRecipe(only(recipe(`${THREE}\n* ${line}`, `# Cook. ${LONG}\n# x`)))
        .temperatures;
    expect(
      temperatures("1 kg boneless [[Cookbook:Beef|beef]] or lamb cubes"),
    ).toEqual(["WHOLE_MEAT"]);
    expect(temperatures("2 [[Cookbook:Salt|chicken bouillon cubes]]")).toEqual(
      [],
    );
  });

  it.each([
    [
      "bread that ferments",
      THREE,
      `# ${LONG}\n# Let the dough ferment, then bake.`,
      "Onion Bread",
    ],
    [
      "canned kidney beans",
      `${THREE}\n* 1 can [[Cookbook:Rice|kidney beans]]`,
      `# ${LONG}\n# x`,
      "Dish",
    ],
    [
      "cooled, then refrigerated",
      THREE,
      `# ${LONG}\n# Cool to room temperature, then refrigerate for 2 days.`,
      "Dish",
    ],
    [
      "chicken cooked enough",
      `${THREE}\n* 1 [[Cookbook:Chicken|chicken]]`,
      `# ${LONG}\n# Roast to an internal temperature of 165°F.`,
      "Dish",
    ],
    [
      "broth without a cooking step",
      `${THREE}\n* 1 cup [[Cookbook:Chicken|chicken broth]]`,
      `# ${LONG}\n# x`,
      "Dish",
    ],
  ])("allows %s", (_case, ingredients, steps, title) => {
    expect(codes(ingredients, steps, { title })).toEqual([]);
  });

  it("says which safe temperatures apply", () => {
    const temperatures = (line: string) =>
      checkRecipe(only(recipe(`${THREE}\n* ${line}`, `# Cook. ${LONG}\n# x`)))
        .temperatures;
    expect(temperatures("1 [[Cookbook:Chicken|chicken]]")).toEqual(["POULTRY"]);
    expect(temperatures("1 lb [[Cookbook:Beef|ground beef]]")).toEqual([
      "GROUND_MEAT",
    ]);
    expect(temperatures("1 lb [[Cookbook:Beef|chuck]]")).toEqual([
      "WHOLE_MEAT",
    ]);
    expect(temperatures("2 [[Cookbook:Egg|eggs]]")).toEqual(["EGGS"]);
    expect(temperatures("1 cup [[Cookbook:Milk|milk]]")).toEqual([]);
  });

  it("marks the second of two pages with the same ingredients", () => {
    const all = read(
      recipe(THREE, `# ${LONG}\n# x`, { title: "One" }),
      recipe(THREE, `# ${LONG}\n# y`, { title: "Two" }),
    ).recipes.map((r) => ({ recipe: r, checked: checkRecipe(r) }));
    markDuplicates(all);
    expect(all.map((a) => a.checked.issues.map((i) => i.code))).toEqual([
      [],
      ["DUPLICATE"],
    ]);
  });
});
