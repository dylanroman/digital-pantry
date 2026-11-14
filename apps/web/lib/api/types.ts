/**
 * Response shapes of the Digital Pantry API (apps/api). Decimals arrive as
 * strings (e.g. "2.500") so no precision is lost.
 */

export type PantryRole = "OWNER" | "MEMBER";
export type InviteStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "REVOKED";
export type FoodSourceType = "USDA_BRANDED" | "USER_DEFINED";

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

export interface Nutrient {
  nutrientId: string;
  nutrientName: string;
  unit: Unit;
}

export interface FoodSummary {
  foodId: string;
  sourceType: FoodSourceType;
  fdcId: number | null;
  foodName: string;
  brand: Brand | null;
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

export interface PantryFood {
  pantryId: string;
  foodId: string;
  quantity: string;
  food: FoodSummary;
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
