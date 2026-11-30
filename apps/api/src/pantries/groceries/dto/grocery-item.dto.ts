import { ApiProperty } from "@nestjs/swagger";
import { IsBoolean } from "class-validator";

import { FoodSummaryDto } from "../../../catalog/foods/dto/food.dto.js";

export class UpdateGroceryItemDto {
  @ApiProperty({ description: "Ticked off the list" })
  @IsBoolean()
  checked: boolean;
}

export class GroceryItemDto {
  @ApiProperty({ format: "uuid" })
  pantryId: string;

  @ApiProperty({ example: "Home" })
  pantryName: string;

  @ApiProperty({ format: "uuid" })
  foodId: string;

  @ApiProperty({ description: "Ticked off the list" })
  checked: boolean;

  @ApiProperty({ type: FoodSummaryDto })
  food: FoodSummaryDto;
}
