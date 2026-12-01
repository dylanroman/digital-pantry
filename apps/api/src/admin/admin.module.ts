import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { AdminAuthGuard } from "./admin-auth.guard.js";
import { AdminAuthService } from "./admin-auth.service.js";
import { AdminController, AdminLoginController } from "./admin.controller.js";
import { AdminService } from "./admin.service.js";
import { RetentionService } from "./retention.service.js";

@Module({
  imports: [AuthModule],
  controllers: [AdminLoginController, AdminController],
  providers: [AdminAuthService, AdminAuthGuard, AdminService, RetentionService],
})
export class AdminModule {}
