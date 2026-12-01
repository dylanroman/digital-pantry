import { describe, expect, it } from "vitest";

import { haveText, isId, ratingText, recipesHref, shortList } from "./recipes";

describe("recipes", () => {
  it("builds links", () => {
    expect(recipesHref({})).toBe("/recipes");
    expect(recipesHref({ pantry: "p", q: "a b", page: 2 })).toBe(
      "/recipes?pantry=p&q=a+b&page=2",
    );
    expect(recipesHref({ pantry: "p", haveAll: true })).toBe(
      "/recipes?pantry=p&have=all",
    );
    expect(recipesHref({ pantry: "p", haveAll: false })).toBe(
      "/recipes?pantry=p",
    );
  });

  it("says what you have", () => {
    expect(haveText(5, 6)).toBe("You have 5 of 6");
    expect(haveText(6, 6)).toBe("You have everything");
    expect(haveText(0, 0)).toBe("You have everything");
  });

  it("shows an average from the first rating", () => {
    expect(ratingText({ average: null, count: 0 })).toBe("Not rated yet");
    expect(ratingText({ average: 4, count: 1 })).toBe(
      "4.0 out of 5, from 1 rating",
    );
    expect(ratingText({ average: 4.5, count: 2 })).toBe(
      "4.5 out of 5, from 2 ratings",
    );
  });

  it("recognizes ids", () => {
    expect(isId("0a0a0a0a-0000-4000-8000-000000000001")).toBe(true);
    expect(isId("../users")).toBe(false);
    expect(isId(undefined)).toBe(false);
  });

  it("shortens lists, but not by one", () => {
    expect(shortList([], 2)).toBe("");
    expect(shortList(["Egg", "Milk", "Flour"], 2)).toBe("Egg, Milk, Flour");
    expect(shortList(["Egg", "Milk", "Flour", "Rice"], 2)).toBe(
      "Egg, Milk and 2 more",
    );
  });
});
