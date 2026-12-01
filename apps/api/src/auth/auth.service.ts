import { randomUUID } from "node:crypto";

import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";

import { normalizeEmail } from "../common/utils/normalize.js";
import { EnvironmentVariables } from "../config/env.validation.js";
import { PrismaErrorCode, isPrismaError } from "../prisma/prisma-errors.js";
import { PrismaService } from "../prisma/prisma.service.js";
import {
  toUserProfileDto,
  UserProfileDto,
} from "../users/dto/user-profile.dto.js";
import { AuthResponseDto } from "./dto/auth-response.dto.js";
import { LoginDto, RegisterDto } from "./dto/auth.dto.js";
import { AccessTokenPayload } from "./jwt-payload.js";
import { LoginAttemptsService } from "./login-attempts.service.js";
import { PasswordService } from "./password.service.js";
import { SessionsService } from "./sessions.service.js";

const INVALID_CREDENTIALS = "Invalid email or password";
const EMAIL_TAKEN = "An account with this email already exists";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly attempts: LoginAttemptsService,
    private readonly sessions: SessionsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Creates the User, UserAuth and UserPassword rows with the same UUID in
   * one transaction, so a user can never exist without credentials.
   */
  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const email = normalizeEmail(dto.email);

    const existing = await this.prisma.userAuth.findUnique({
      where: { email },
      select: { userId: true },
    });
    if (existing) throw new ConflictException(EMAIL_TAKEN);

    const passwordHash = await this.passwords.hash(dto.password);
    const userId = randomUUID();

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { userId, firstName: dto.firstName, lastName: dto.lastName },
        });
        await tx.userAuth.create({
          data: { userId, email, password: { create: { passwordHash } } },
        });
        return created;
      });

      this.logger.log({ userId }, "User registered");
      return this.issueToken(toUserProfileDto({ ...user, auth: { email } }));
    } catch (error) {
      // Two concurrent registrations with the same email: the unique index wins.
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException(EMAIL_TAKEN);
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const email = normalizeEmail(dto.email);
    const user = await this.verifyPassword(email, dto.password);
    return this.issueToken(toUserProfileDto({ ...user, auth: { email } }));
  }

  /**
   * Checks an email + password. Accounts without a password (signed up with
   * Google) fail the same way as wrong passwords, after the same work, so
   * responses don't reveal which accounts exist or how they sign in. Too many
   * wrong passwords for one email make it wait (see LoginAttemptsService).
   */
  async verifyPassword(
    email: string,
    password: string,
  ): Promise<{
    userId: string;
    firstName: string;
    lastName: string;
    createdAt: Date;
  }> {
    await this.attempts.begin(email);
    const auth = await this.prisma.userAuth.findUnique({
      where: { email },
      include: { user: true, password: true },
    });

    if (!auth?.password) {
      await this.passwords.verifyAgainstDummy(password);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const { passwordHash } = auth.password;
    const valid = await this.passwords.verify(passwordHash, password);
    if (!valid) throw new UnauthorizedException(INVALID_CREDENTIALS);
    await this.attempts.succeeded(email);

    if (this.passwords.needsRehash(passwordHash)) {
      await this.prisma.userPassword.update({
        where: { userId: auth.userId },
        data: { passwordHash: await this.passwords.hash(password) },
      });
    }
    return auth.user;
  }

  /** Adds a password to an account that has none (signed up with Google). */
  async setPassword(userId: string, password: string): Promise<void> {
    const passwordHash = await this.passwords.hash(password);
    try {
      await this.prisma.userPassword.create({
        data: { userId, passwordHash },
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException({
          code: "PASSWORD_ALREADY_SET",
          message: "This account already has a password",
        });
      }
      throw error;
    }
  }

  /** Starts a session and returns its access token. */
  async issueToken(user: UserProfileDto): Promise<AuthResponseDto> {
    const expiresIn = this.config.get("JWT_EXPIRES_IN_SECONDS", {
      infer: true,
    });
    const payload: AccessTokenPayload = {
      sub: user.userId,
      sid: await this.sessions.create(user.userId, expiresIn),
    };
    const accessToken = await this.jwt.signAsync(payload);
    return { accessToken, tokenType: "Bearer", expiresIn, user };
  }
}
