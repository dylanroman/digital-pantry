import { Module } from "@nestjs/common";

import { CatalogModule } from "../catalog/catalog.module.js";
import { ReceiptsController } from "./receipts.controller.js";
import { ReceiptsService } from "./receipts.service.js";

@Module({
  imports: [CatalogModule],
  controllers: [ReceiptsController],
  providers: [ReceiptsService],
})
export class ReceiptsModule {}
