import { pickVaried, similarity } from "./recommend.js";

const recipe = (recipeId: string, score: number, ingredients: string) => ({
  recipeId,
  score,
  ingredientIds: ingredients.split(" "),
});
const ids = (picks: { recipeId: string }[]) => picks.map((p) => p.recipeId);

describe("pickVaried", () => {
  it("picks the best first, up to the count", () => {
    const candidates = [
      recipe("b", 0.5, "rice beans"),
      recipe("a", 0.9, "egg milk"),
      recipe("c", 0.4, "pasta tomato"),
    ];
    expect(ids(pickVaried(candidates, 2))).toEqual(["a", "b"]);
    expect(ids(pickVaried(candidates, 9))).toEqual(["a", "b", "c"]);
    expect(pickVaried([], 3)).toEqual([]);
    expect(pickVaried(candidates, 0)).toEqual([]);
  });

  it("puts something different before another version of the same dish", () => {
    const picks = pickVaried(
      [
        recipe("waffles", 0.9, "egg milk flour butter"),
        recipe("more waffles", 0.89, "egg milk flour butter"),
        recipe("tomato salad", 0.6, "tomato cucumber onion"),
        recipe("toast", 0.1, "bread"),
      ],
      4,
    );
    expect(ids(picks)).toEqual([
      "waffles",
      "tomato salad",
      "more waffles",
      "toast",
    ]);
  });

  it("doesn't change what it was given", () => {
    const candidates = [recipe("a", 1, "egg"), recipe("b", 0.5, "egg")];
    pickVaried(candidates, 2);
    expect(ids(candidates)).toEqual(["a", "b"]);
  });
});

describe("similarity", () => {
  it("is what's shared out of everything", () => {
    expect(similarity(new Set("ab"), new Set("ab"))).toBe(1);
    expect(similarity(new Set("ab"), new Set("bc"))).toBeCloseTo(1 / 3);
    expect(similarity(new Set("ab"), new Set())).toBe(0);
  });
});
