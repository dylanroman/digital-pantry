import { describe, expect, it } from "vitest";

import type { UsdaDataType } from "./api/types";
import {
  distinctNames,
  matchesWords,
  nameWithAttributes,
  simplifyName,
} from "./food-name";

const simplify = (
  foodName: string,
  dataType: UsdaDataType | null = "SR_LEGACY",
  brandName: string | null = null,
) => simplifyName({ foodName, dataType, brandName });

const food = (foodId: string, foodName: string, custom = false) => ({
  foodId,
  foodName,
  usdaDataType: custom ? null : ("FOUNDATION" as const),
  brand: null,
});

describe("simplifyName", () => {
  it("splits a name from its attributes", () => {
    expect(simplify("Chicken, breast, boneless, skinless, raw")).toEqual({
      name: "Chicken Breast",
      attributes: ["Boneless", "Skinless", "Raw"],
    });
    expect(
      simplify(
        "Chicken, broilers or fryers, breast, meat only, cooked, stewed",
      ),
    ).toEqual({
      name: "Chicken Breast",
      attributes: ["Broilers or fryers", "Meat only", "Cooked", "Stewed"],
    });
    // Parentheses are details; who hands it out isn't.
    expect(
      simplify(
        "Chickpeas (garbanzo beans, bengal gram), canned (Includes foods for USDA's Food Distribution Program)",
      ),
    ).toEqual({
      name: "Chickpeas",
      attributes: ["Canned", "Garbanzo beans, bengal gram"],
    });
  });

  it.each([
    // Meat: the animal, then the cut.
    ["Beef, ground, 80% lean meat / 20% fat, raw", "Ground Beef"],
    [
      "Beef, round, eye of round roast, boneless, select, raw",
      "Beef Eye of Round Roast",
    ],
    [
      "Beef, short loin, porterhouse steak, separable lean only, raw",
      "Beef Porterhouse Steak",
    ],
    ["Beef, flank, steak, boneless, choice, raw", "Beef Flank Steak"],
    ["Beef, round, top round, boneless, choice, raw", "Beef Top Round"],
    ["Beef, composite of trimmed retail cuts, choice, raw", "Beef"],
    ["Pork, cured, bacon, cooked, restaurant", "Bacon"],
    ["Pork, cured, ham, whole, roasted", "Ham"],
    ["Turkey, whole, meat and skin, raw", "Whole Turkey"],
    ["Game meat, elk, ground, cooked", "Ground Elk"],
    ["Fish, salmon, Atlantic, farm raised, raw", "Atlantic Salmon"],
    ["Crustaceans, shrimp, mixed species, raw", "Shrimp"],
    // Others: the kind, then the food.
    ["Cheese, cheddar", "Cheddar Cheese"],
    ["Beans, black, mature seeds, raw", "Black Beans"],
    ["Beans, snap, green, raw", "Green Beans"],
    ["Beans, baked, canned, vegetarian", "Baked Beans"],
    ["Peppers, bell, red, raw", "Red Bell Peppers"],
    ["Peppers, sweet, green, raw", "Green Bell Peppers"],
    ["Lettuce, cos or romaine, raw", "Romaine Lettuce"],
    ["Onions, spring or scallions (includes tops and bulb), raw", "Scallions"],
    ["Squash, summer, zucchini, includes skin, raw", "Zucchini"],
    ["Squash, winter, butternut, raw", "Butternut Squash"],
    ["Apples, raw, fuji, with skin", "Fuji Apples"],
    ["Bananas, raw", "Bananas"],
    ["Nuts, almonds, whole, raw", "Almonds"],
    ["Spices, garlic powder", "Garlic Powder"],
    ["Oil, olive, extra virgin", "Olive Oil"],
    ["Flour, wheat, all-purpose, enriched, bleached", "All-Purpose Flour"],
    ["Sugars, granulated", "Granulated Sugar"],
    ["Salt, table", "Table Salt"],
    ["Rice, white, long-grain, regular, raw, enriched", "White Rice"],
    ["Pasta, dry, enriched, spaghetti", "Spaghetti"],
    ["Bread, whole-wheat, commercially prepared", "Whole-Wheat Bread"],
    ["Juice, prune, shelf-stable", "Prune Juice"],
    [
      "Orange juice, chilled, with added calcium and vitamins A, D, E",
      "Orange Juice",
    ],
    // Dairy and eggs
    ["Milk, reduced fat, fluid, 2% milkfat", "Reduced Fat Milk"],
    ["Milk, whole, 3.25% milkfat", "Whole Milk"],
    ["Milk, buttermilk, fluid, cultured, lowfat", "Buttermilk"],
    ["Yogurt, Greek, strawberry, nonfat", "Greek Yogurt"],
    ["Butter, stick, unsalted", "Butter"],
    ["Cream, fluid, half and half", "Half and Half"],
    ["Egg, whole, raw, fresh", "Eggs"],
    ["Eggs, Grade A, Large, egg yolk", "Egg Yolk"],
    ["Egg, white, raw, frozen, pasteurized", "Egg White"],
    // Prepared, and brands in capitals
    ["Soup, chicken broth, ready-to-serve", "Chicken Broth"],
    ["Soup, tomato, canned, condensed", "Tomato Soup"],
    ["Salad dressing, ranch dressing, regular", "Ranch Dressing"],
    ["Restaurant, Chinese, fried rice, without meat", "Fried Rice"],
    ["Cereals ready-to-eat, GENERAL MILLS, CHEERIOS", "Cheerios"],
    ["McDONALD'S, BIG MAC", "Big Mac"],
    ["Alcoholic beverage, wine, table, white", "White Wine"],
    ["Beverages, tea, green, ready to drink, sweetened", "Green Tea"],
  ])("%s is %s", (full, name) => {
    expect(simplify(full).name).toBe(name);
  });

  it("keeps what makes brands different", () => {
    expect(simplify("McDONALD'S, BIG MAC").attributes).toEqual(["McDonald's"]);
    expect(simplify("Yogurt, Greek, strawberry, nonfat").attributes).toEqual([
      "Strawberry",
      "Nonfat",
    ]);
  });

  it("tidies up packaged products", () => {
    const branded = (name: string, brand = "") =>
      simplify(name, "BRANDED", brand);
    // The end repeats the start.
    expect(branded("RASPBERRY LOW FAT YOGURT, RASPBERRY")).toEqual({
      name: "Raspberry Low Fat Yogurt",
      attributes: [],
    });
    // The brand is shown by itself.
    expect(
      branded("BUMBLE BEE, ALBACORE TUNA WITH JALAPENOS", "BUMBLE BEE"),
    ).toEqual({ name: "Albacore Tuna with Jalapenos", attributes: [] });
    expect(branded("DARK CHOCOLATE, MINT COOKIE CRUNCH")).toEqual({
      name: "Dark Chocolate",
      attributes: ["Mint Cookie Crunch"],
    });
    expect(branded("MACARONI PRODUCT, SPAGHETTI").name).toBe("Spaghetti");
    expect(branded("COOKIES, CHOCOLATE CHIP").name).toBe(
      "Chocolate Chip Cookies",
    );
    // A list isn't a name and its attributes.
    expect(branded("TURKEY, HAM & SALAMI HOAGIE").name).toBe(
      "Turkey, Ham & Salami Hoagie",
    );
    expect(branded("GRADE A JUMBO EGGS").name).toBe("Grade A Jumbo Eggs");
    expect(branded("BBQ SAUCE").name).toBe("BBQ Sauce");
    expect(branded("Cheerios Cereal", "Cheerios").name).toBe("Cheerios Cereal");
  });

  it("leaves custom foods as they were typed", () => {
    expect(simplify("grandma's CHILI, hot, frozen", null)).toEqual({
      name: "grandma's CHILI, hot, frozen",
      attributes: [],
    });
  });

  it("always has a name", () => {
    for (const odd of [",", "raw", "Raw, dry", "()", "(raw)", "X, (Y", ", a"]) {
      for (const type of ["SR_LEGACY", "BRANDED"] as const) {
        expect(simplify(odd, type).name.trim()).not.toBe("");
      }
    }
  });
});

describe("showing foods together", () => {
  it("adds what differs to foods with the same short name", () => {
    const names = distinctNames([
      food("1", "Chicken, breast, boneless, skinless, raw"),
      food("2", "Chicken, breast, meat and skin, raw"),
      food("3", "Bananas, raw"),
      food("3", "Bananas, raw"),
    ]);
    expect(Object.fromEntries(names)).toEqual({
      1: "Chicken Breast (Boneless, Skinless)",
      2: "Chicken Breast (Meat and skin)",
      3: "Bananas",
    });
    expect(nameWithAttributes({ name: "Rice", attributes: [] })).toBe("Rice");
  });

  it("finds foods by the short name or the full one", () => {
    const breast = food("1", "Chicken, broilers or fryers, breast, raw");
    expect(matchesWords(breast, "chicken breast")).toBe(true);
    expect(matchesWords(breast, "Broilers")).toBe(true);
    expect(matchesWords(breast, "chicken thigh")).toBe(false);
    expect(matchesWords(food("2", "Beans, black, raw"), "black beans")).toBe(
      true,
    );
  });
});
