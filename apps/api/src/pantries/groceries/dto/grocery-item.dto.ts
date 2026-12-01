import { ApiProperty } from "@nestjs/swagger";
import { IsBoolean } from "class-validator";

import { FoodSummaryDto } from "../../../catalog/foods/dto/food.dto.js";

export class UpdateGroceryItemDto {
  @ApiProperty({ description: "Ticked off the list" })
  @IsBoolean()
  checked: boolean;
}

/** Something a recipe needs, by name: there's no particular food yet. */
export class GroceryIngredientDto {
  @ApiProperty({ format: "uuid" })
  pantryId: string;

  @ApiProperty({ example: "Home" })
  pantryName: string;

  @ApiProperty({ format: "uuid" })
  ingredientId: string;

  @ApiProperty({ example: "Milk" })
  ingredientName: string;

  @ApiProperty({ description: "Ticked off the list" })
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
