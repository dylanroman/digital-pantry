import { Module } from "@nestjs/common";

import { CatalogModule } from "../catalog/catalog.module";

import { PantryFoodsController } from "./foods/pantry-foods.controller";
import { PantryFoodsService } from "./foods/pantry-foods.service";
import { InvitesController } from "./invites/invites.controller";
import { InvitesService } from "./invites/invites.service";
import { PantryInvitesController } from "./invites/pantry-invites.controller";
import { PantryMembersController } from "./members/pantry-members.controller";
import { PantryMembersService } from "./members/pantry-members.service";
import { PantriesController } from "./pantries.controller";
import { PantriesService } from "./pantries.service";
import { PantryAccessService } from "./pantry-access.service";

@Module({
  imports: [CatalogModule],
  controllers: [
    PantriesController,
    PantryMembersController,
    PantryInvitesController,
    InvitesController,
    PantryFoodsController,
  ],
  providers: [
    PantryAccessService,
    PantriesService,
    PantryMembersService,
    InvitesService,
    PantryFoodsService,
  ],
})
export class PantriesModule {}
