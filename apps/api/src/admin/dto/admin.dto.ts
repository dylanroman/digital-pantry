import { Transform } from "class-transformer";
import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";

import { PaginationQueryDto } from "../../common/dto/pagination.dto.js";
import type {
  RecipeLineKind,
  RecipeReportReason,
  RecipeStatus,
} from "../../generated/prisma/enums.js";
import { trimString } from "../../common/utils/normalize.js";

export class AdminLoginResponseDto {
  accessToken: string;
  expiresIn: number;
  email: string;
}

export class AdminStatsDto {
  email: string;
  users: number;
  /** Joined in the last 7 days. */
  newUsers: number;
  /** Users with a login that hasn't ended. */
  loggedInUsers: number;
  pantries: number;
  customFoods: number;
}

export class ListUsersQueryDto extends PaginationQueryDto {
  /** Part of the name or email. */
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class AdminUserDto {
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

export const RETENTION_PERIODS = ["day", "week"] as const;
export type RetentionPeriod = (typeof RETENTION_PERIODS)[number];

export class RetentionQueryDto {
  @IsOptional()
  @IsIn(RETENTION_PERIODS)
  period: RetentionPeriod = "week";
}

export class RetentionPointDto {
  /** Days or weeks after joining, from 1. */
  period: number;
  /** Users who have finished this period. */
  eligible: number;
  /** Of those, the ones who used the app in it. */
  retained: number;
}

export class RetentionDto {
  period: RetentionPeriod;
  /** The first day use was recorded; null before that. */
  trackedSince: string | null;
  /** Users per day or week, oldest first; the last isn't over yet. */
  active: { start: string; newUsers: number; returningUsers: number }[];
  curve: RetentionPointDto[];
  /** By when they joined, newest first; null where it's too soon or unknown. */
  cohorts: { start: string; size: number; retained: (number | null)[] }[];
}

export const RECIPE_FILTERS = [
  "PUBLISHED",
  "SAMPLE",
  "REVIEW",
  "HELD",
  "HIDDEN",
  "REMOVED",
] as const;

export class AdminRecipesQueryDto extends PaginationQueryDto {
  @IsIn(RECIPE_FILTERS)
  status: (typeof RECIPE_FILTERS)[number] = "HIDDEN";

  /** Part of the title. */
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class AdminRecipeCountsDto {
  published: number;
  /** Of those, approved by an admin. */
  reviewed: number;
  /** Held only until an admin approves them (meat and fish). */
  awaitingApproval: number;
  /** Held for other reasons. */
  held: number;
  hidden: number;
  removed: number;
}

export class AdminRecipeDto {
  recipeId: string;
  title: string;
  status: RecipeStatus;
  sourceUrl: string;
  /** This version was approved by an admin. */
  reviewed: boolean;
  issues: { code: string; detail: string }[];
  reports: { reason: RecipeReportReason; reportedAt: string }[];
  ratingAverage: number | null;
  ratingCount: number;
  lines: { kind: RecipeLineKind; text: string }[];
}
