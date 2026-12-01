import { aliasKey, IngredientMatcher, singular } from "./ingredient-names.js";

const NAMES = [
  ["Egg", "egg", "eggs"],
  ["Milk", "milk"],
  ["Coconut Milk", "coconut milk"],
  ["Butter", "butter"],
  ["Peanut Butter", "peanut butter"],
  ["Cheese", "cheese"],
  ["Cheddar Cheese", "cheddar cheese", "cheddar"],
  ["Cream Cheese", "cream cheese"],
  ["Beans", "bean"],
  ["Black Bean", "black bean"],
  ["Chicken", "chicken"],
  ["Broth", "broth", "chicken broth"],
  ["Beef", "beef"],
  ["Ground Beef", "ground beef"],
  ["Olive Oil", "olive oil"],
  ["Oil", "oil"],
  ["Tomato", "tomato"],
  ["Banana", "banana"],
  ["Apple", "apple"],
  ["Potato", "potato"],
  ["Sweet Potato", "sweet potato"],
  ["Flour", "flour", "all-purpose flour"],
  ["Rice", "rice"],
  ["Cream", "cream"],
  ["Pasta", "pasta"],
  ["Spaghetti", "spaghetti"],
];

describe("IngredientMatcher", () => {
  const matcher = new IngredientMatcher(
    new Map(
      NAMES.flatMap(([name, ...aliases]) =>
        aliases.map((alias): [string, string] => [aliasKey(alias), name]),
      ),
    ),
  );

  it.each([
    ["Large Eggs", ["Egg"]],
    ["LARGE GRADE A CAGE FREE EGGS", ["Egg"]],
    ["Whole Milk", ["Milk"]],
    ["MILK, WHOLE, VITAMIN D ADDED", ["Milk"]],
    ["Coconut milk, canned", ["Coconut Milk"]],
    ["Creamy Peanut Butter", ["Peanut Butter"]],
    ["PEANUT BUTTER, CRUNCHY", ["Peanut Butter"]],
    ["Butter, salted", ["Butter"]],
    ["Cheese, cheddar, sharp, sliced", ["Cheese", "Cheddar Cheese"]],
    ["Shredded Cheddar Cheese", ["Cheddar Cheese", "Cheese"]],
    ["Cream Cheese", ["Cream Cheese"]],
    ["Beans, black, canned", ["Beans", "Black Bean"]],
    ["Boneless Skinless Chicken Breast", ["Chicken"]],
    ["Chicken Broth", ["Broth"]],
    ["Ground Beef", ["Ground Beef", "Beef"]],
    ["Ground Beef 80/20", ["Ground Beef", "Beef"]],
    ["GREAT VALUE, WHOLE MILK", ["Milk"]],
    ["Penne Rigate", ["Pasta"]],
    ["Thin Spaghetti", ["Spaghetti", "Pasta"]],
    ["Mozzarella", ["Cheese"]],
    ["Oil, olive, extra virgin", ["Oil", "Olive Oil"]],
    ["Crushed Tomatoes", ["Tomato"]],
    ["Bananas, raw", ["Banana"]],
    ["Sweet Potatoes", ["Sweet Potato"]],
    ["All-Purpose Flour", ["Flour"]],
    ["Long grain rice (2 lb)", ["Rice"]],
    // Something made from it isn't it.
    ["Apple Juice", []],
    ["Chicken Noodle Soup", []],
    ["Banana Chips", []],
    ["Honey Nut Cheerios", []],
    ["", []],
  ])("%s", (food, ingredients) => {
    expect(matcher.match(food)).toEqual(ingredients);
  });

  it.each([
    ["eggs", "egg"],
    ["tomatoes", "tomato"],
    ["berries", "berry"],
    ["leaves", "leaf"],
    ["radishes", "radish"],
    ["molasses", "molass"],
    ["asparagus", "asparagus"],
    ["olives", "olive"],
  ])("singular(%s)", (word, expected) => {
    expect(singular(word)).toBe(expected);
  });
});
