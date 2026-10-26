import { Module } from "@nestjs/common";

import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { FoodsController } from "./foods/foods.controller";
import { FoodsService } from "./foods/foods.service";
import { FdcClient } from "./foods/usda/fdc.client";
import { UsdaFoodsService } from "./foods/usda/usda-foods.service";

@Module({
  controllers: [FoodsController, CatalogController],
  providers: [FoodsService, CatalogService, FdcClient, UsdaFoodsService],
  exports: [UsdaFoodsService],
})
export class CatalogModule {}
