import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";

import { FoodSourceType, UsdaDataType } from "../../generated/prisma/client.js";
import { trimString } from "../../common/utils/normalize.js";

export const MAX_RECEIPT_LINES = 80;
export const MAX_RECEIPT_LINE_LENGTH = 200;

export class ReceiptLineDto {
  @ApiProperty({
    example: "GV WHL MLK GAL",
    description:
      "The item text from the receipt (price and tax flags optional)",
    maxLength: MAX_RECEIPT_LINE_LENGTH,
  })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_RECEIPT_LINE_LENGTH)
  text: string;

  @ApiPropertyOptional({
    example: "007874235186",
    description:
      "A barcode or UPC printed on the line, if any (some receipts omit the check digit)",
  })
  @IsOptional()
  @Matches(/^\d{6,14}$/, { message: "code must be 6-14 digits" })
  code?: string;
}

export class MatchReceiptDto {
  @ApiProperty({ type: [ReceiptLineDto], maxItems: MAX_RECEIPT_LINES })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_RECEIPT_LINES)
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineDto)
  lines: ReceiptLineDto[];
}

export const MATCH_REASONS = [
  "remembered",
  "barcode",
  "catalog",
  "search",
] as const;
export type MatchReason = (typeof MATCH_REASONS)[number];

/** A food the line might be. Add it with `foodId`, or with `fdcId` if `foodId` is null. */
export class ReceiptCandidateDto {
  @ApiProperty({
    type: String,
    format: "uuid",
    nullable: true,
    description: "Set when the food is already in the database",
  })
  foodId: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 2676443 })
  fdcId: number | null;

  @ApiProperty({ enum: FoodSourceType })
  sourceType: FoodSourceType;

  @ApiProperty({
    enum: UsdaDataType,
    nullable: true,
    description: "USDA dataset (null for user-defined foods)",
  })
  usdaDataType: UsdaDataType | null;

  @ApiProperty({ example: "Whole Milk" })
  foodName: string;

  @ApiProperty({ type: String, nullable: true, example: "Great Value" })
  brandName: string | null;

  @ApiProperty({ type: String, nullable: true, example: "Milk" })
  categoryName: string | null;

  @ApiProperty({ type: String, nullable: true, example: "240.000" })
  servingSize: string | null;

  @ApiProperty({ type: String, nullable: true, example: "ml" })
  servingSizeUnit: string | null;

  @ApiProperty({
    enum: MATCH_REASONS,
    description:
      "remembered: you (or, for USDA foods, other users) confirmed this line before; barcode: the printed code matched; catalog: a food already in the database; search: USDA branded-food search",
  })
  reason: MatchReason;
}

export class ReceiptLineMatchDto {
  @ApiProperty({ example: "GV WHL MLK GAL" })
  text: string;

  @ApiProperty({
    example: "great value whole milk",
    description: "The text searched for, with abbreviations expanded",
  })
  expanded: string;

  @ApiProperty({
    type: [ReceiptCandidateDto],
    description: "Best first; empty when nothing matched",
  })
  candidates: ReceiptCandidateDto[];
}
