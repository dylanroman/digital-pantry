/**
 * Sample food catalog. The foods are stored as USDA_BRANDED (they stand in
 * for FoodData Central branded foods) but the values are illustrative, NOT
 * imported from USDA: fdc_id uses a fictional 9,000,000+ range, and
 * last_synced_at is set to the time the seed ran.
 *
 * IDs are fixed so the seed is idempotent and tests can reference them.
 */
const id = (prefix: number, n: number) =>
  `00000000-0000-4000-8000-${String(prefix * 10_000 + n).padStart(12, "0")}`;

export const UNITS = {
  g: { unitId: id(1, 1), unitName: "g" },
  mg: { unitId: id(1, 2), unitName: "mg" },
  ug: { unitId: id(1, 3), unitName: "µg" },
  kcal: { unitId: id(1, 4), unitName: "kcal" },
  ml: { unitId: id(1, 5), unitName: "ml" },
} as const;

export const BRANDS = {
  generic: { brandId: id(2, 1), brandName: "Generic" },
  sunrise: { brandId: id(2, 2), brandName: "Sunrise Farms" },
  greenValley: { brandId: id(2, 3), brandName: "Green Valley" },
  oceanCatch: { brandId: id(2, 4), brandName: "Ocean Catch" },
} as const;

export const NUTRIENTS = {
  energy: {
    nutrientId: id(3, 1),
    nutrientName: "Energy",
    unitId: UNITS.kcal.unitId,
  },
  protein: {
    nutrientId: id(3, 2),
    nutrientName: "Protein",
    unitId: UNITS.g.unitId,
  },
  fat: {
    nutrientId: id(3, 3),
    nutrientName: "Total lipid (fat)",
    unitId: UNITS.g.unitId,
  },
  carbs: {
    nutrientId: id(3, 4),
    nutrientName: "Carbohydrate, by difference",
    unitId: UNITS.g.unitId,
  },
  sugars: {
    nutrientId: id(3, 5),
    nutrientName: "Total sugars",
    unitId: UNITS.g.unitId,
  },
  fiber: {
    nutrientId: id(3, 6),
    nutrientName: "Fiber, total dietary",
    unitId: UNITS.g.unitId,
  },
  sodium: {
    nutrientId: id(3, 7),
    nutrientName: "Sodium, Na",
    unitId: UNITS.mg.unitId,
  },
  calcium: {
    nutrientId: id(3, 8),
    nutrientName: "Calcium, Ca",
    unitId: UNITS.mg.unitId,
  },
  vitaminD: {
    nutrientId: id(3, 9),
    nutrientName: "Vitamin D (D2 + D3)",
    unitId: UNITS.ug.unitId,
  },
} as const;

type NutrientKey = keyof typeof NUTRIENTS;

interface FoodSeed {
  foodId: string;
  fdcId: number;
  foodName: string;
  brandId: string;
  servingSize: string;
  servingSizeUnit: string;
  /** A USDA FoodData Central branded-food category name. */
  category: string;
  nutrients: Partial<Record<NutrientKey, string>>;
}

export const FOODS = {
  oats: {
    foodId: id(4, 1),
    category: "Cereal",
    fdcId: 9_000_001,
    foodName: "Rolled Oats",
    brandId: BRANDS.sunrise.brandId,
    servingSize: "40",
    servingSizeUnit: UNITS.g.unitId,
    nutrients: {
      energy: "150",
      protein: "5",
      fat: "2.5",
      carbs: "27",
      sugars: "1",
      fiber: "4",
      sodium: "0",
    },
  },
  milk: {
    foodId: id(4, 2),
    category: "Milk",
    fdcId: 9_000_002,
    foodName: "Whole Milk",
    brandId: BRANDS.sunrise.brandId,
    servingSize: "240",
    servingSizeUnit: UNITS.ml.unitId,
    nutrients: {
      energy: "150",
      protein: "8",
      fat: "8",
      carbs: "12",
      sugars: "12",
      sodium: "105",
      calcium: "300",
      vitaminD: "2.9",
    },
  },
  rice: {
    foodId: id(4, 3),
    category: "Rice",
    fdcId: 9_000_003,
    foodName: "Long Grain Brown Rice",
    brandId: BRANDS.greenValley.brandId,
    servingSize: "45",
    servingSizeUnit: UNITS.g.unitId,
    nutrients: {
      energy: "160",
      protein: "3.5",
      fat: "1.5",
      carbs: "34",
      fiber: "2",
      sodium: "0",
    },
  },
  blackBeans: {
    foodId: id(4, 4),
    category: "Canned & Bottled Beans",
    fdcId: 9_000_004,
    foodName: "Black Beans, Canned",
    brandId: BRANDS.greenValley.brandId,
    servingSize: "130",
    servingSizeUnit: UNITS.g.unitId,
    nutrients: {
      energy: "110",
      protein: "7",
      fat: "0.5",
      carbs: "20",
      fiber: "8",
      sodium: "140",
      calcium: "40",
    },
  },
  tuna: {
    foodId: id(4, 5),
    category: "Canned Tuna",
    fdcId: 9_000_005,
    foodName: "Chunk Light Tuna in Water",
    brandId: BRANDS.oceanCatch.brandId,
    servingSize: "56",
    servingSizeUnit: UNITS.g.unitId,
    nutrients: {
      energy: "50",
      protein: "11",
      fat: "0.5",
      sodium: "180",
      vitaminD: "1.1",
    },
  },
  banana: {
    foodId: id(4, 6),
    category: "Pre-Packaged Fruit & Vegetables",
    fdcId: 9_000_006,
    foodName: "Banana",
    brandId: BRANDS.generic.brandId,
    servingSize: "118",
    servingSizeUnit: UNITS.g.unitId,
    nutrients: {
      energy: "105",
      protein: "1.3",
      fat: "0.4",
      carbs: "27",
      sugars: "14.4",
      fiber: "3.1",
      sodium: "1",
    },
  },
  eggs: {
    foodId: id(4, 7),
    category: "Eggs & Egg Substitutes",
    fdcId: 9_000_007,
    foodName: "Large Eggs",
    brandId: BRANDS.sunrise.brandId,
    servingSize: "50",
    servingSizeUnit: UNITS.g.unitId,
    nutrients: {
      energy: "70",
      protein: "6",
      fat: "5",
      carbs: "0.5",
      sodium: "70",
      calcium: "28",
      vitaminD: "1",
    },
  },
  oliveOil: {
    foodId: id(4, 8),
    category: "Vegetable & Cooking Oils",
    fdcId: 9_000_008,
    foodName: "Extra Virgin Olive Oil",
    brandId: BRANDS.generic.brandId,
    servingSize: "15",
    servingSizeUnit: UNITS.ml.unitId,
    nutrients: { energy: "120", fat: "14", sodium: "0" },
  },
} satisfies Record<string, FoodSeed>;
