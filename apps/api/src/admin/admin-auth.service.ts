import { Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { isUUID } from "class-validator";

import type { LoginDto } from "../auth/dto/auth.dto.js";
import { LoginAttemptsService } from "../auth/login-attempts.service.js";
import { PasswordService } from "../auth/password.service.js";
import type { EnvironmentVariables } from "../config/env.validation.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { AuthenticatedAdmin } from "./admin-auth.guard.js";
import type { AdminLoginResponseDto } from "./dto/admin.dto.js";

/** Admin logins last an hour. */
export const ADMIN_SESSION_SECONDS = 60 * 60;

/**
 * Admin login. Admins aren't users: they have their own table, sessions and
 * token audience, so neither kind of token works in the other's place.
 */
@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger(AdminAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly attempts: LoginAttemptsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async login({ email, password }: LoginDto): Promise<AdminLoginResponseDto> {
    const attemptKey = `admin|${email}`;
    await this.attempts.begin(attemptKey);
    const admin = await this.prisma.admin.findUnique({ where: { email } });
    if (!admin) await this.passwords.verifyAgainstDummy(password);
    if (
      !admin ||
      !(await this.passwords.verify(admin.passwordHash, password))
    ) {
      this.logger.warn("Failed admin login");
      throw new UnauthorizedException("Invalid email or password");
    }
    await this.attempts.succeeded(attemptKey);

    const { adminId } = admin;
    const now = Date.now();
    await this.prisma.adminSession.deleteMany({
      where: { adminId, expiresAt: { lte: new Date(now) } },
    });
    const { sessionId } = await this.prisma.adminSession.create({
      data: {
        adminId,
        expiresAt: new Date(now + ADMIN_SESSION_SECONDS * 1000),
      },
    });
    this.logger.log({ adminId }, "Admin logged in");
    return {
      accessToken: await this.jwt.signAsync(
        { sub: adminId, sid: sessionId },
        { audience: this.audience(), expiresIn: ADMIN_SESSION_SECONDS },
      ),
      expiresIn: ADMIN_SESSION_SECONDS,
      email: admin.email,
    };
  }

  async authenticate(token: string): Promise<AuthenticatedAdmin> {
    const invalid = () =>
      new UnauthorizedException("Invalid or expired access token");
    let payload: { sub?: unknown; sid?: unknown };
    try {
      payload = await this.jwt.verifyAsync(token, {
        audience: this.audience(),
      });
    } catch {
      throw invalid();
    }
    const { sub: adminId, sid: sessionId } = payload;
    if (
      typeof adminId !== "string" ||
      typeof sessionId !== "string" ||
      !isUUID(adminId, "all") ||
      !isUUID(sessionId, "all")
    ) {
      throw invalid();
    }
    const session = await this.prisma.adminSession.findUnique({
      where: { sessionId, adminId, expiresAt: { gt: new Date() } },
    });
    if (!session) throw invalid();
    return { adminId, sessionId };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.adminSession.deleteMany({ where: { sessionId } });
  }

  private audience(): string {
    return `${this.config.get("JWT_AUDIENCE", { infer: true })}:admin`;
  }
}
