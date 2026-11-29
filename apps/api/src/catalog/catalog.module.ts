import { Module } from "@nestjs/common";

import { CatalogController } from "./catalog.controller.js";
import { CatalogService } from "./catalog.service.js";
import { FoodsController } from "./foods/foods.controller.js";
import { FoodsService } from "./foods/foods.service.js";
import { FdcClient } from "./foods/usda/fdc.client.js";
import { UsdaController } from "./foods/usda/usda.controller.js";
import { UsdaFoodsService } from "./foods/usda/usda-foods.service.js";
import { UsdaSearchService } from "./foods/usda/usda-search.service.js";
import { FdcProductsService } from "./products/fdc-products.service.js";

@Module({
  controllers: [FoodsController, CatalogController, UsdaController],
  providers: [
    FoodsService,
    CatalogService,
    FdcClient,
    UsdaFoodsService,
    UsdaSearchService,
    FdcProductsService,
  ],
  exports: [UsdaFoodsService, FdcProductsService],
})
export class CatalogModule {}
