// A stand-in for USDA FoodData Central used by the browser tests, so they
// never call the real API. Serves GET /fdc/v1/foods/search and /fdc/v1/food/:id
// with the same response shapes (subset) as https://api.nal.usda.gov/fdc/v1.
//
// Usage: node e2e/mock-fdc-server.mjs <port> <api-key>
import { createServer } from "node:http";
import { argv } from "node:process";

const PORT = Number(argv[2] ?? 4199);
const API_KEY = argv[3] ?? "e2e-fdc-key";

const nutrient = (name, unitName, amount) => ({
  type: "FoodNutrient",
  nutrient: { name, unitName },
  amount,
});

const FOODS = [
  {
    fdcId: 7000001,
    description: "Cheerios Cereal",
    dataType: "Branded",
    brandName: "Cheerios",
    brandOwner: "General Mills",
    brandedFoodCategory: "Processed Cereal Products",
    servingSize: 20,
    servingSizeUnit: "GRM",
    householdServingFullText: "3/4 cup (20g)",
    foodNutrients: [
      nutrient("Energy", "kcal", 359),
      nutrient("Protein", "g", 12.82),
      nutrient("Iron, Fe", "mg", 32.31),
    ],
  },
  {
    fdcId: 7000002,
    description: "Honey Nut Cheerios",
    dataType: "Branded",
    brandName: "Cheerios",
    brandOwner: "General Mills",
    brandedFoodCategory: "Processed Cereal Products",
    servingSize: 37,
    servingSizeUnit: "GRM",
    householdServingFullText: "1 cup (37g)",
    foodNutrients: [
      nutrient("Energy", "kcal", 378),
      nutrient("Total Sugars", "g", 32.4),
    ],
  },
  {
    fdcId: 7000003,
    description: "Original Oat Milk",
    dataType: "Branded",
    brandName: "",
    brandOwner: "Oat Farms Co.",
    brandedFoodCategory: "Plant Based Milk",
    servingSize: 240,
    servingSizeUnit: "MLT",
    householdServingFullText: "1 cup (240 ml)",
    foodNutrients: [
      nutrient("Energy", "kcal", 50),
      nutrient("Calcium, Ca", "mg", 145.8),
    ],
  },
  {
    fdcId: 7000004,
    description: "Great Value Whole Milk",
    dataType: "Branded",
    brandName: "Great Value",
    brandOwner: "Walmart Inc.",
    brandedFoodCategory: "Milk",
    servingSize: 240,
    servingSizeUnit: "ml",
    householdServingFullText: "1 cup",
    foodNutrients: [
      nutrient("Energy", "kcal", 62.5),
      nutrient("Protein", "g", 3.33),
    ],
  },
  {
    fdcId: 7000005,
    description: "2% Reduced Fat Milk",
    dataType: "Branded",
    brandName: "Kroger",
    brandOwner: "The Kroger Co.",
    brandedFoodCategory: "Milk",
    servingSize: 240,
    servingSizeUnit: "ml",
    foodNutrients: [nutrient("Energy", "kcal", 50)],
  },
  {
    fdcId: 7000006,
    description: "Organic Large Brown Eggs",
    dataType: "Branded",
    brandName: "Simple Truth Organic",
    brandOwner: "The Kroger Co.",
    brandedFoodCategory: "Eggs & Egg Substitutes",
    servingSize: 50,
    servingSizeUnit: "g",
    foodNutrients: [
      nutrient("Energy", "kcal", 140),
      nutrient("Protein", "g", 12),
    ],
  },
  {
    fdcId: 7000007,
    description: "Sourdough Bread",
    dataType: "Branded",
    brandName: "Private Selection",
    brandOwner: "The Kroger Co.",
    brandedFoodCategory: "Breads & Buns",
    servingSize: 56,
    servingSizeUnit: "g",
    foodNutrients: [nutrient("Energy", "kcal", 250)],
  },
];

function searchHit(food) {
  // Search hits name the category `foodCategory` and omit nutrients here.
  const { brandedFoodCategory, ...rest } = food;
  return { ...rest, foodNutrients: [], foodCategory: brandedFoodCategory };
}

const json = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  if (url.pathname === "/health") return json(res, 200, { ok: true });
  if (req.headers["x-api-key"] !== API_KEY)
    return json(res, 403, { error: "bad key" });

  if (url.pathname === "/fdc/v1/foods/search") {
    const query = (url.searchParams.get("query") ?? "").toLowerCase();
    const pageSize = Number(url.searchParams.get("pageSize") ?? 50);
    const page = Number(url.searchParams.get("pageNumber") ?? 1);
    const matches = FOODS.filter((f) =>
      f.description.toLowerCase().includes(query),
    );
    return json(res, 200, {
      totalHits: matches.length,
      currentPage: page,
      totalPages: Math.max(1, Math.ceil(matches.length / pageSize)),
      foods: matches
        .slice((page - 1) * pageSize, page * pageSize)
        .map(searchHit),
      aggregations: { dataType: { Branded: matches.length }, nutrients: {} },
    });
  }

  const match = /^\/fdc\/v1\/food\/(\d+)$/.exec(url.pathname);
  if (match) {
    const food = FOODS.find((f) => f.fdcId === Number(match[1]));
    return food ? json(res, 200, food) : json(res, 404);
  }
  return json(res, 404);
}).listen(PORT, () => console.log(`mock FDC on :${PORT}`));
