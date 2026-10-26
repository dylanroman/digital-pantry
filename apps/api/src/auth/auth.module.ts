import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";

import { EnvironmentVariables } from "../config/env.validation";
import { UsersModule } from "../users/users.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { PasswordService } from "./password.service";

@Module({
  imports: [
    UsersModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => {
        const issuer = config.get("JWT_ISSUER", { infer: true });
        const audience = config.get("JWT_AUDIENCE", { infer: true });
        return {
          secret: config.get("JWT_SECRET", { infer: true }),
          signOptions: {
            algorithm: "HS256",
            expiresIn: config.get("JWT_EXPIRES_IN_SECONDS", { infer: true }),
            issuer,
            audience,
          },
          verifyOptions: { algorithms: ["HS256"], issuer, audience },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    JwtAuthGuard,
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
  ],
  exports: [PasswordService],
})
export class AuthModule {}
