import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";

import { SortOrderQueryDto } from "../../common/dto/pagination.dto.js";
import { trimString } from "../../common/utils/normalize.js";

export class SearchQueryDto extends SortOrderQueryDto {
  @ApiPropertyOptional({
    description: "Case-insensitive substring match on the name",
    maxLength: 100,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class ListBrandsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: ["brandName"], default: "brandName" })
  @IsOptional()
  @IsIn(["brandName"])
  sortBy = "brandName" as const;
}

export class ListNutrientsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "Only nutrients measured in this unit",
  })
  @IsOptional()
  @IsUUID("all")
  unitId?: string;

  @ApiPropertyOptional({ enum: ["nutrientName"], default: "nutrientName" })
  @IsOptional()
  @IsIn(["nutrientName"])
  sortBy = "nutrientName" as const;
}

export class ListUnitsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: ["unitName"], default: "unitName" })
  @IsOptional()
  @IsIn(["unitName"])
  sortBy = "unitName" as const;
}

export class ListCategoriesQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({ enum: ["categoryName"], default: "categoryName" })
  @IsOptional()
  @IsIn(["categoryName"])
  sortBy = "categoryName" as const;
}
