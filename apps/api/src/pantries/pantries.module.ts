import { Module } from "@nestjs/common";

import { CatalogModule } from "../catalog/catalog.module.js";
import { IngredientsModule } from "../recipes/ingredients.module.js";

import { PantryFoodsController } from "./foods/pantry-foods.controller.js";
import { PantryFoodsService } from "./foods/pantry-foods.service.js";
import { GroceriesController } from "./groceries/groceries.controller.js";
import { GroceriesService } from "./groceries/groceries.service.js";
import { InvitesController } from "./invites/invites.controller.js";
import { InvitesService } from "./invites/invites.service.js";
import { PantryInvitesController } from "./invites/pantry-invites.controller.js";
import { PantryMembersController } from "./members/pantry-members.controller.js";
import { PantryMembersService } from "./members/pantry-members.service.js";
import { PantriesController } from "./pantries.controller.js";
import { PantriesService } from "./pantries.service.js";
import { PantryAccessService } from "./pantry-access.service.js";

@Module({
  imports: [CatalogModule, IngredientsModule],
  controllers: [
    PantriesController,
    PantryMembersController,
    PantryInvitesController,
    InvitesController,
    PantryFoodsController,
    GroceriesController,
  ],
  providers: [
    PantryAccessService,
    PantriesService,
    PantryMembersService,
    InvitesService,
    PantryFoodsService,
    GroceriesService,
  ],
  exports: [PantryAccessService],
})
export class PantriesModule {}
