/**
 * Response shapes of the Digital Pantry API (apps/api). Decimals arrive as
 * strings (e.g. "2.500") so no precision is lost.
 */

export type PantryRole = "OWNER" | "MEMBER";
export type InviteStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "REVOKED";
export type FoodSourceType = "USDA_BRANDED" | "USER_DEFINED";
/** USDA dataset: packaged products, or generic foods (Foundation, SR Legacy). */
export type UsdaDataType = "BRANDED" | "FOUNDATION" | "SR_LEGACY";

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface Page<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface UserProfile {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  createdAt: string;
}

export interface UserSummary {
  userId: string;
  firstName: string;
  lastName: string;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: UserProfile;
}

export interface AdminLoginResponse {
  accessToken: string;
  expiresIn: number;
  email: string;
}

export interface AdminStats {
  /** The admin's own. */
  email: string;
  users: number;
  newUsers: number;
  loggedInUsers: number;
  pantries: number;
  customFoods: number;
}

export interface AdminRetention {
  period: "day" | "week";
  /** The first day use was recorded; null before that. */
  trackedSince: string | null;
  /** Oldest first; the last isn't over yet. */
  active: { start: string; newUsers: number; returningUsers: number }[];
  curve: { period: number; eligible: number; retained: number }[];
  /** By when they joined, newest first; null where it's too soon or unknown. */
  cohorts: { start: string; size: number; retained: (number | null)[] }[];
}

export interface AdminUser {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  createdAt: string;
  password: boolean;
  google: boolean;
  ownedPantries: number;
  activeSessions: number;
}

export interface GoogleSignInResponse {
  status: "SIGNED_IN" | "ACCOUNT_CREATED" | "LINK_REQUIRED";
  email: string;
  auth: AuthResponse | null;
  linkToken: string | null;
}

/** How the signed-in user can sign in. */
export interface SignInMethods {
  email: string;
  password: boolean;
  google: { linked: boolean; linkedAt: string | null };
  /** Google sign-in is configured on the API. */
  googleAvailable: boolean;
}

export interface Pantry {
  pantryId: string;
  pantryName: string;
  ownerId: string;
  role: PantryRole;
  memberCount: number;
  foodCount: number;
}

export interface PantryMember {
  userId: string;
  pantryId: string;
  firstName: string;
  lastName: string;
  role: PantryRole;
}

export interface PantryInvite {
  pantryId: string;
  pantryName: string;
  userId: string;
  status: InviteStatus;
  invitee: UserSummary;
  invitedBy: UserSummary;
}

export interface Unit {
  unitId: string;
  unitName: string;
}

export interface Brand {
  brandId: string;
  brandName: string;
}

/** A USDA FoodData Central branded-food category. */
export interface Category {
  categoryId: string;
  categoryName: string;
}

export interface Nutrient {
  nutrientId: string;
  nutrientName: string;
  unit: Unit;
}

export interface FoodSummary {
  foodId: string;
  sourceType: FoodSourceType;
  fdcId: number | null;
  /** USDA dataset; null for user-defined foods. */
  usdaDataType: UsdaDataType | null;
  /** 14-digit GTIN for branded USDA foods, else null. */
  barcode: string | null;
  foodName: string;
  brand: Brand | null;
  category: Category | null;
  servingSize: string | null;
  servingSizeUnit: Unit | null;
  lastSyncedAt: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface FoodNutrient {
  nutrientId: string;
  nutrientName: string;
  amount: string;
  unit: Unit;
}

export interface FoodDetail extends FoodSummary {
  nutrients: FoodNutrient[];
}

/** A food on a pantry's grocery list: used up or removed from the pantry. */
export interface GroceryItem {
  pantryId: string;
  pantryName: string;
  foodId: string;
  /** Ticked off. */
  checked: boolean;
  food: FoodSummary;
}

/** An ingredient on a pantry's grocery list: a recipe needs it. */
export interface GroceryIngredient {
  pantryId: string;
  pantryName: string;
  ingredientId: string;
  ingredientName: string;
  checked: boolean;
}

export type GroceryKind = "food" | "ingredient";

export interface RecipeRating {
  /** From the first rating on; null without any. */
  average: number | null;
  count: number;
}

export type RecipeReportReason = "SAFETY" | "WRONG" | "COPYRIGHT" | "OTHER";

export type SafeTemperature =
  "POULTRY" | "GROUND_MEAT" | "WHOLE_MEAT" | "FISH" | "EGGS";

export interface RecipeSummary {
  recipeId: string;
  title: string;
  description: string | null;
  servings: string | null;
  time: string | null;
  /** Without optional ingredients and staples. */
  requiredCount: number;
  /** Null without a pantry. */
  haveCount: number | null;
  rating: RecipeRating;
}

/** Picked for what's in a pantry. */
export interface RecommendedRecipe extends RecipeSummary {
  /** Ingredients the pantry has, the most telling first. */
  uses: string[];
  missing: string[];
}

export interface RecipeLine {
  kind:
    | "INGREDIENT_HEADING"
    | "INGREDIENT"
    | "OPTIONAL_INGREDIENT"
    | "STEP_HEADING"
    | "STEP"
    | "WARNING";
  text: string;
  /** Salt, water, oil and the like. */
  staple: boolean;
  /** Ingredient lines, with a pantry. */
  have: boolean | null;
}

export interface RecipeDetail extends RecipeSummary {
  lines: RecipeLine[];
  temperatures: SafeTemperature[];
  source: { title: string; url: string; license: string; licenseUrl: string };
  myStars: number | null;
  reported: boolean;
}

export interface AdminRecipeCounts {
  published: number;
  reviewed: number;
  /** Held only until an admin approves them (meat and fish). */
  awaitingApproval: number;
  held: number;
  hidden: number;
  removed: number;
}

export interface AdminRecipe {
  recipeId: string;
  title: string;
  status: "PUBLISHED" | "HELD" | "HIDDEN" | "REMOVED";
  sourceUrl: string;
  reviewed: boolean;
  issues: { code: string; detail: string }[];
  reports: { reason: RecipeReportReason; reportedAt: string }[];
  ratingAverage: number | null;
  ratingCount: number;
  lines: { kind: RecipeLine["kind"]; text: string }[];
}

export interface PantryFood {
  pantryId: string;
  foodId: string;
  quantity: string;
  notes: string | null;
  food: FoodSummary;
}

/** A hit from the API's USDA FoodData Central search. */
export interface UsdaSearchResult {
  fdcId: number;
  dataType: UsdaDataType;
  foodName: string;
  brandName: string | null;
  categoryName: string | null;
  servingSize: string | null;
  servingSizeUnit: string | null;
  householdServing: string | null;
  /** Set when the food is already in the database. */
  foodId: string | null;
}

export type ReceiptMatchReason =
  "remembered" | "barcode" | "catalog" | "search";

/** A food a receipt line might be. Add by foodId, or by fdcId if not imported. */
export interface ReceiptCandidate {
  foodId: string | null;
  fdcId: number | null;
  sourceType: FoodSourceType;
  /** null for user-defined foods */
  usdaDataType: UsdaDataType | null;
  foodName: string;
  brandName: string | null;
  categoryName: string | null;
  servingSize: string | null;
  servingSizeUnit: string | null;
  reason: ReceiptMatchReason;
}

export interface ReceiptLineMatch {
  text: string;
  /** The searched text, abbreviations expanded. */
  expanded: string;
  candidates: ReceiptCandidate[];
}

export interface ConsumeResult {
  pantryId: string;
  foodId: string;
  consumed: string;
  quantity: string;
  removed: boolean;
}

export interface ApiErrorDetail {
  field: string;
  messages: string[];
}
