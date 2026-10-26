import { randomUUID } from "node:crypto";

import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";

import { normalizeEmail } from "../common/utils/normalize";
import { EnvironmentVariables } from "../config/env.validation";
import { PrismaErrorCode, isPrismaError } from "../prisma/prisma-errors";
import { PrismaService } from "../prisma/prisma.service";
import {
  toUserProfileDto,
  UserProfileDto,
} from "../users/dto/user-profile.dto";
import { AuthResponseDto } from "./dto/auth-response.dto";
import { LoginDto, RegisterDto } from "./dto/auth.dto";
import { AccessTokenPayload } from "./jwt-payload";
import { PasswordService } from "./password.service";

const INVALID_CREDENTIALS = "Invalid email or password";
const EMAIL_TAKEN = "An account with this email already exists";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Creates the User and UserAuth rows with the same UUID in one transaction,
   * so a user can never exist without credentials (or vice versa).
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
        await tx.userAuth.create({ data: { userId, email, passwordHash } });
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
    const auth = await this.prisma.userAuth.findUnique({
      where: { email },
      include: { user: true },
    });

    if (!auth) {
      await this.passwords.verifyAgainstDummy(dto.password);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const valid = await this.passwords.verify(auth.passwordHash, dto.password);
    if (!valid) throw new UnauthorizedException(INVALID_CREDENTIALS);

    if (this.passwords.needsRehash(auth.passwordHash)) {
      const passwordHash = await this.passwords.hash(dto.password);
      await this.prisma.userAuth.update({
        where: { userId: auth.userId },
        data: { passwordHash },
      });
    }

    return this.issueToken(toUserProfileDto({ ...auth.user, auth: { email } }));
  }

  private async issueToken(user: UserProfileDto): Promise<AuthResponseDto> {
    const payload: AccessTokenPayload = { sub: user.userId };
    const accessToken = await this.jwt.signAsync(payload);
    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: this.config.get("JWT_EXPIRES_IN_SECONDS", { infer: true }),
      user,
    };
  }
}
