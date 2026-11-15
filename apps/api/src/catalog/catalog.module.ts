import { Module } from "@nestjs/common";

import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { FoodsController } from "./foods/foods.controller";
import { FoodsService } from "./foods/foods.service";
import { FdcClient } from "./foods/usda/fdc.client";
import { UsdaController } from "./foods/usda/usda.controller";
import { UsdaFoodsService } from "./foods/usda/usda-foods.service";
import { UsdaSearchService } from "./foods/usda/usda-search.service";
import { FdcProductsService } from "./products/fdc-products.service";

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
