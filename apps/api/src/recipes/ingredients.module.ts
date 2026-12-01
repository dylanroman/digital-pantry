import { Module } from "@nestjs/common";

import { IngredientsService } from "./ingredients.service.js";

@Module({ providers: [IngredientsService], exports: [IngredientsService] })
export class IngredientsModule {}
