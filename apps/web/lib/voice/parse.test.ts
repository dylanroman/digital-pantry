import { describe, expect, it } from "vitest";

import {
  amountToAdd,
  matchItems,
  parseVoiceCommand,
  readSpokenItems,
  resolveAmount,
  spokenIntent,
  type VoiceItem,
} from "./parse";

const pantry: VoiceItem[] = [
  { foodId: "eggs", name: "Large Eggs", quantity: "12.000" },
  { foodId: "milk", name: "Whole Milk", quantity: "1.000" },
  { foodId: "bananas", name: "Bananas, raw", quantity: "6.000" },
  { foodId: "beans", name: "Black Beans, Canned", quantity: "3.000" },
  { foodId: "oats", name: "Rolled Oats", quantity: "2.000" },
  { foodId: "mac", name: "Macaroni and Cheese", quantity: "4.000" },
  { foodId: "cheddar", name: "Cheddar Cheese", quantity: "1.000" },
  { foodId: "noodles", name: "Egg Noodles", quantity: "2.000" },
  {
    foodId: "cheerios",
    name: "Honey Nut Cheerios",
    brand: "General Mills",
    quantity: "2.000",
  },
];

/** [foodId, amount] per line, for compact assertions. */
function parse(text: string) {
  return parseVoiceCommand(text, pantry).map((line) => [
    line.foodId,
    line.amount.kind === "count" ? line.amount.value : line.amount.kind,
  ]);
}

describe("parseVoiceCommand", () => {
  it("reads several items with different amounts", () => {
    expect(
      parse("I used two eggs, half the milk and threw out the bananas"),
    ).toEqual([
      ["eggs", "2"],
      ["milk", "half"],
      ["bananas", "all"],
    ]);
  });

  it("reads digits, decimals, fractions and units", () => {
    expect(parse("ate 3 bananas and 1.5 cups of oats")).toEqual([
      ["bananas", "3"],
      ["oats", "1.5"],
    ]);
    expect(parse("one and a half gallons of milk")).toEqual([["milk", "1.5"]]);
    expect(parse("used 1/2 a can of black beans")).toEqual([["beans", "0.5"]]);
    expect(parse("a dozen eggs")).toEqual([["eggs", "12"]]);
    expect(parse("half a dozen eggs")).toEqual([["eggs", "6"]]);
    expect(parse("twenty one eggs")).toEqual([["eggs", "21"]]);
    expect(parse("a couple of bananas")).toEqual([["bananas", "2"]]);
  });

  it("defaults to one, or all of it for verbs like finished", () => {
    expect(parse("eggs")).toEqual([["eggs", "1"]]);
    expect(parse("ate an egg")).toEqual([["eggs", "1"]]);
    expect(parse("finished the oats")).toEqual([["oats", "all"]]);
    expect(parse("we're out of black beans")).toEqual([["beans", "all"]]);
    expect(parse("remove the cheerios please")).toEqual([["cheerios", "all"]]);
    expect(parse("the milk is gone")).toEqual([["milk", "all"]]);
    expect(parse("used up the rest of the oats")).toEqual([["oats", "all"]]);
    // A said amount wins over the verb.
    expect(parse("threw out 2 eggs")).toEqual([["eggs", "2"]]);
  });

  it("reads an amount said after the item", () => {
    expect(parse("eggs 3")).toEqual([["eggs", "3"]]);
  });

  it("keeps an item whose name has 'and' in it together", () => {
    expect(parse("finished the mac and cheese")).toEqual([["mac", "all"]]);
    expect(parse("used macaroni and cheese and eggs")).toEqual([
      ["mac", "1"],
      ["eggs", "1"],
    ]);
    expect(parse("eggs and milk")).toEqual([
      ["eggs", "1"],
      ["milk", "1"],
    ]);
  });

  it("adds up the same item said twice", () => {
    expect(parse("two eggs and then two more eggs")).toEqual([["eggs", "4"]]);
    expect(parse("half the milk and the rest of the milk")).toEqual([
      ["milk", "all"],
    ]);
  });

  it("keeps things that aren't in the pantry, unmatched", () => {
    const [line] = parseVoiceCommand("used some caviar", pantry);
    expect(line).toMatchObject({
      heard: "used some caviar",
      phrase: "caviar",
      foodId: null,
      candidates: [],
    });
  });

  it("skips filler with no item", () => {
    expect(parse("um okay")).toEqual([]);
    expect(parse("")).toEqual([]);
  });
});

describe("matchItems", () => {
  const best = (phrase: string) => matchItems(phrase, pantry)[0]?.foodId;

  it("prefers the item the words describe", () => {
    expect(best("eggs")).toBe("eggs");
    expect(best("egg noodles")).toBe("noodles");
    expect(best("cheese")).toBe("cheddar");
    expect(best("banana")).toBe("bananas");
    expect(best("milk")).toBe("milk");
  });

  it("matches brands, abbreviations and near misses", () => {
    expect(best("general mills cereal")).toBe("cheerios");
    expect(best("mac")).toBe("mac");
    expect(best("chedder")).toBe("cheddar");
  });

  it("matches nothing for unrelated words", () => {
    expect(matchItems("dish soap", pantry)).toEqual([]);
  });
});

describe("resolveAmount", () => {
  it("turns amounts into a change for the item", () => {
    expect(resolveAmount({ kind: "count", value: "2" }, "12.000")).toEqual({
      all: false,
      value: "2",
    });
    expect(resolveAmount({ kind: "half" }, "1.000")).toEqual({
      all: false,
      value: "0.5",
    });
    expect(resolveAmount({ kind: "all" }, "3.000")).toEqual({
      all: true,
      value: "3",
    });
  });

  it("treats as much as there is, or more, as all of it", () => {
    expect(resolveAmount({ kind: "count", value: "12" }, "12.000")).toEqual({
      all: true,
      value: "12",
    });
    expect(resolveAmount({ kind: "count", value: "5" }, "2.000")).toEqual({
      all: true,
      value: "2",
    });
    expect(resolveAmount({ kind: "half" }, "0.001")).toEqual({
      all: true,
      value: "0.001",
    });
  });
});

describe("readSpokenItems (adding)", () => {
  /** [phrase, amount to add] per item. */
  const read = (text: string) =>
    readSpokenItems(text).map((item) => [
      item.phrase,
      amountToAdd(item.amount),
    ]);

  it("reads what was bought, with amounts and units", () => {
    expect(
      read(
        "I bought a dozen eggs, 2 cans of black beans and some bananas at the store",
      ),
    ).toEqual([
      ["eggs", "12"],
      ["black beans", "2"],
      ["bananas", "1"],
    ]);
    expect(
      read("add one and a half pounds of ground beef to the pantry"),
    ).toEqual([["ground beef", "1.5"]]);
    expect(read("picked up milk, bread. Also 3 apples")).toEqual([
      ["milk", "1"],
      ["bread", "1"],
      ["apples", "3"],
    ]);
  });

  it("keeps half and half together", () => {
    expect(read("got a carton of half and half and two lemons")).toEqual([
      ["half and half", "1"],
      ["lemons", "2"],
    ]);
    expect(read("half and half")).toEqual([["half and half", "1"]]);
  });

  it("marks which clauses an 'and' joined, for names like mac and cheese", () => {
    expect(
      readSpokenItems("bought mac and cheese, eggs").map((item) => [
        item.phrase,
        item.afterAnd,
        item.explicit,
      ]),
    ).toEqual([
      ["mac", false, true],
      ["cheese", true, false],
      ["eggs", false, false],
    ]);
  });

  it("splits items where a new amount starts, without 'and'", () => {
    expect(
      read(
        "add one new york strip steak one soy sauce one mirin and one chili oil",
      ),
    ).toEqual([
      ["new york strip steak", "1"],
      ["soy sauce", "1"],
      ["mirin", "1"],
      ["chili oil", "1"],
    ]);
    expect(read("bought 2 cans of beans 3 apples a dozen eggs")).toEqual([
      ["beans", "2"],
      ["apples", "3"],
      ["eggs", "12"],
    ]);
    expect(read("a bag of chips a jar of salsa")).toEqual([
      ["chips", "1"],
      ["salsa", "1"],
    ]);
    expect(read("milk two eggs")).toEqual([
      ["milk", "1"],
      ["eggs", "2"],
    ]);
    expect(
      readSpokenItems("used one egg two milk").map((item) => [
        item.heard,
        item.intent,
        item.explicit,
      ]),
    ).toEqual([
      ["used one egg", "remove", true],
      ["two milk", "remove", true],
    ]);
  });

  it("doesn't split names and amounts that contain numbers", () => {
    expect(read("bought twenty one eggs")).toEqual([["eggs", "21"]]);
    expect(read("one and a half pounds of beef")).toEqual([["beef", "1.5"]]);
    expect(read("two seven up")).toEqual([["seven up", "2"]]);
    expect(read("one five spice powder")).toEqual([["five spice powder", "1"]]);
    expect(read("milk two gallons")).toEqual([["milk two gallons", "1"]]);
    expect(read("eggs two")).toEqual([["eggs", "2"]]);
    expect(read("a cup of a soup")).toEqual([["a soup", "1"]]);
    expect(read("half a dozen eggs")).toEqual([["eggs", "6"]]);
    expect(read("rice a roni")).toEqual([["rice a roni", "1"]]);
    expect(read("milk half gallon")).toEqual([["milk half gallon", "1"]]);
  });

  it("tells adding from removing by the verbs", () => {
    const intent = (text: string) => spokenIntent(readSpokenItems(text));
    expect(intent("I bought eggs and got some milk")).toBe("add");
    expect(intent("used two eggs and finished the milk")).toBe("remove");
    expect(intent("eggs and milk")).toBeNull();
    expect(intent("bought eggs and used the milk")).toBeNull();
  });
});

describe("parseVoiceCommand (no 'and')", () => {
  it("removes several items said one after another", () => {
    expect(parse("used two eggs one milk half the bananas")).toEqual([
      ["eggs", "2"],
      ["milk", "1"],
      ["bananas", "half"],
    ]);
  });
});
