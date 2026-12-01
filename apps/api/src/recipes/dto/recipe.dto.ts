import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";

import { PaginationQueryDto } from "../../common/dto/pagination.dto.js";
import { toBoolean, trimString } from "../../common/utils/normalize.js";
import {
  RecipeLineKind,
  RecipeReportReason,
  SafeTemperature,
} from "../../generated/prisma/enums.js";

export class RecipeQueryDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "Compare with what's in this pantry (any member)",
  })
  @IsOptional()
  @IsUUID("all")
  pantryId?: string;
}

export class ListRecipesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "Sort by how much of each recipe this pantry has (any member)",
  })
  @IsOptional()
  @IsUUID("all")
  pantryId?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: "Words that must all be in the title",
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: "Only recipes the pantry has everything for (needs pantryId)",
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  haveAll?: boolean;
}

export class RecommendRecipesQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 24, default: 6 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  limit: number = 6;

  @ApiPropertyOptional({
    description: "Only recipes the pantry has everything for",
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  haveAll?: boolean;
}

export class RateRecipeDto {
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  stars: number;
}

export class ReportRecipeDto {
  @ApiProperty({ enum: RecipeReportReason })
  @IsIn(Object.values(RecipeReportReason))
  reason: RecipeReportReason;
}

export class RecipeRatingDto {
  @ApiProperty({ type: Number, nullable: true, example: 4.5 })
  average: number | null;

  @ApiProperty({ example: 2 })
  count: number;
}

export class RecipeSummaryDto {
  @ApiProperty({ format: "uuid" })
  recipeId: string;

  @ApiProperty({ example: "Baked Ziti" })
  title: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true, example: "8" })
  servings: string | null;

  @ApiProperty({ type: String, nullable: true, example: "45–60 minutes" })
  time: string | null;

  @ApiProperty({
    description: "Ingredients it needs, without optional ones and staples",
  })
  requiredCount: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "How many of them the pantry has; null without a pantry",
  })
  haveCount: number | null;

  @ApiProperty({ type: RecipeRatingDto })
  rating: RecipeRatingDto;
}

export class RecommendedRecipeDto extends RecipeSummaryDto {
  @ApiProperty({
    type: [String],
    example: ["Banana", "Egg"],
    description: "Its ingredients that the pantry has",
  })
  uses: string[];

  @ApiProperty({
    type: [String],
    example: ["Rolled Oat"],
    description: "Its ingredients that the pantry doesn't have",
  })
  missing: string[];
}

export class RecipeLineDto {
  @ApiProperty({ enum: RecipeLineKind })
  kind: RecipeLineKind;

  @ApiProperty({ example: "2 cups milk" })
  text: string;

  @ApiProperty({ description: "Only staples (salt, water, oil, ...)" })
  staple: boolean;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      "Ingredient lines: whether the pantry has it; null without a pantry",
  })
  have: boolean | null;
}

export class RecipeSourceDto {
  @ApiProperty({ example: "Baked Ziti" })
  title: string;

  @ApiProperty({ example: "https://en.wikibooks.org/wiki/Cookbook:Baked_Ziti" })
  url: string;

  @ApiProperty({ example: "CC BY-SA 4.0" })
  license: string;

  @ApiProperty({
    example: "https://creativecommons.org/licenses/by-sa/4.0/",
  })
  licenseUrl: string;
}

export class RecipeDetailDto extends RecipeSummaryDto {
  @ApiProperty({ type: [RecipeLineDto] })
  lines: RecipeLineDto[];

  @ApiProperty({ enum: SafeTemperature, isArray: true })
  temperatures: SafeTemperature[];

  @ApiProperty({ type: RecipeSourceDto })
  source: RecipeSourceDto;

  @ApiProperty({ type: Number, nullable: true, description: "Your stars" })
  myStars: number | null;

  @ApiProperty({ description: "You reported it" })
  reported: boolean;
}

export class AddedGroceriesDto {
  @ApiProperty({ type: [String], example: ["Milk", "Egg"] })
  added: string[];
}
