import { Module } from "@nestjs/common";

import { PantriesModule } from "../pantries/pantries.module.js";
import { IngredientsModule } from "./ingredients.module.js";
import { RecipesController } from "./recipes.controller.js";
import { RecipesService } from "./recipes.service.js";

@Module({
  imports: [PantriesModule, IngredientsModule],
  controllers: [RecipesController],
  providers: [RecipesService],
})
export class RecipesModule {}
