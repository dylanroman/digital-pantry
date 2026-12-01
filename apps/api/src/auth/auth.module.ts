import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";

import { EnvironmentVariables } from "../config/env.validation.js";
import { UsersModule } from "../users/users.module.js";
import { ActivityService } from "./activity.service.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { GoogleAuthController } from "./google/google-auth.controller.js";
import { GoogleAuthService } from "./google/google-auth.service.js";
import { GoogleIdTokenVerifier } from "./google/google-id-token.verifier.js";
import { JwtAuthGuard } from "./jwt-auth.guard.js";
import { LoginAttemptsService } from "./login-attempts.service.js";
import { PasswordService } from "./password.service.js";
import { SessionsService } from "./sessions.service.js";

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
  controllers: [AuthController, GoogleAuthController],
  providers: [
    AuthService,
    GoogleAuthService,
    GoogleIdTokenVerifier,
    PasswordService,
    LoginAttemptsService,
    SessionsService,
    ActivityService,
    JwtAuthGuard,
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
  ],
  exports: [JwtModule, LoginAttemptsService, PasswordService, SessionsService],
})
export class AuthModule {}
