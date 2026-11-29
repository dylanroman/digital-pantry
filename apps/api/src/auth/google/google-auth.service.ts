import { randomUUID } from "node:crypto";

import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";

import { normalizeEmail } from "../../common/utils/normalize.js";
import type { EnvironmentVariables } from "../../config/env.validation.js";
import { AuthProvider } from "../../generated/prisma/client.js";
import { PrismaErrorCode, isPrismaError } from "../../prisma/prisma-errors.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { toUserProfileDto } from "../../users/dto/user-profile.dto.js";
import { AuthService } from "../auth.service.js";
import type { AuthResponseDto } from "../dto/auth-response.dto.js";
import type { SignInMethodsDto } from "../dto/sign-in-methods.dto.js";
import type {
  GoogleIdTokenDto,
  GoogleLinkWithPasswordDto,
  GoogleSignInResponseDto,
} from "./dto/google.dto.js";
import {
  GoogleEmailNotVerifiedError,
  type GoogleIdentity,
  GoogleIdTokenVerifier,
  GoogleSignInDisabledError,
  GoogleUnavailableError,
  InvalidGoogleTokenError,
} from "./google-id-token.verifier.js";

/** Proves "this Google account wants to link to the account with this email". */
interface LinkTokenPayload {
  typ: "google-link";
  /** Google subject */
  gsub: string;
  email: string;
}

const LINK_TOKEN_TTL_SECONDS = 10 * 60;
const NAME_MAX = 100;

/**
 * Sign in with Google. Accounts are matched by Google's stable user id
 * (`sub`), never by email alone: a Google account whose email matches an
 * existing account must prove it owns that account (its password, or being
 * signed in to it) before they're linked.
 */
@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly verifier: GoogleIdTokenVerifier,
    private readonly auth: AuthService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Signs in, creates an account, or asks to link an existing one. */
  async signIn(dto: GoogleIdTokenDto): Promise<GoogleSignInResponseDto> {
    const identity = await this.verify(dto);
    const email = normalizeEmail(identity.email);

    for (let attempt = 0; attempt < 2; attempt++) {
      const linked = await this.findLinkedUser(identity.sub);
      if (linked) {
        return {
          status: "SIGNED_IN",
          email: linked.email,
          auth: await this.tokenFor(linked.userId),
          linkToken: null,
        };
      }

      const existing = await this.prisma.userAuth.findUnique({
        where: { email },
        select: { userId: true, password: { select: { userId: true } } },
      });
      if (existing && !existing.password) {
        // An account created with Google has no password to confirm, and is
        // already linked to the Google account that created it (Google can't
        // be disconnected without a password). Don't send it to a password
        // step it can't complete.
        throw new ConflictException({
          code: "GOOGLE_ACCOUNT_MISMATCH",
          message:
            "This email's account signs in with a different Google account. Use that Google account.",
        });
      }
      if (existing) {
        return {
          status: "LINK_REQUIRED",
          email,
          auth: null,
          linkToken: await this.signLinkToken(identity.sub, email),
        };
      }

      try {
        const userId = await this.createAccount(identity, email);
        this.logger.log({ userId }, "User registered with Google");
        return {
          status: "ACCOUNT_CREATED",
          email,
          auth: await this.tokenFor(userId),
          linkToken: null,
        };
      } catch (error) {
        // A concurrent request created the account or link first: look again.
        if (!isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
          throw error;
        }
      }
    }
    throw new ConflictException("Please try signing in with Google again");
  }

  /** Confirms an existing account's password, links Google, and signs in. */
  async linkWithPassword(
    dto: GoogleLinkWithPasswordDto,
  ): Promise<AuthResponseDto> {
    let payload: LinkTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<LinkTokenPayload>(dto.linkToken, {
        audience: this.linkAudience(),
      });
    } catch {
      throw new UnauthorizedException({
        code: "INVALID_LINK_TOKEN",
        message:
          "This link request expired or isn't valid. Sign in with Google again.",
      });
    }
    if (payload.typ !== "google-link") {
      throw new UnauthorizedException({
        code: "INVALID_LINK_TOKEN",
        message: "This link request isn't valid. Sign in with Google again.",
      });
    }

    const user = await this.auth.verifyPassword(payload.email, dto.password);
    await this.createLink(user.userId, payload.gsub);
    this.logger.log({ userId: user.userId }, "Google account linked");
    return this.auth.issueToken(
      toUserProfileDto({ ...user, auth: { email: payload.email } }),
    );
  }

  /** Links Google to the signed-in user; the emails must match. */
  async link(userId: string, dto: GoogleIdTokenDto): Promise<SignInMethodsDto> {
    const identity = await this.verify(dto);
    const auth = await this.prisma.userAuth.findUnique({
      where: { userId },
      select: { email: true },
    });
    if (!auth) throw new NotFoundException("User not found");
    if (normalizeEmail(identity.email) !== auth.email) {
      throw new ConflictException({
        code: "GOOGLE_EMAIL_MISMATCH",
        message: `Use a Google account with the same email as your Digital Pantry account (${auth.email})`,
      });
    }

    const linked = await this.findLinkedUser(identity.sub);
    if (linked?.userId !== userId) {
      await this.createLink(userId, identity.sub);
      this.logger.log({ userId }, "Google account linked");
    }
    return this.signInMethods(userId);
  }

  /** Disconnects Google. Accounts without a password must keep it. */
  async unlink(userId: string): Promise<SignInMethodsDto> {
    const [link, password] = await Promise.all([
      this.prisma.userOAuthAccount.findUnique({
        where: { userId_provider: { userId, provider: AuthProvider.GOOGLE } },
      }),
      this.prisma.userPassword.findUnique({ where: { userId } }),
    ]);
    if (!link) throw new NotFoundException("No Google account is linked");
    if (!password) {
      throw new ConflictException({
        code: "GOOGLE_ONLY_SIGN_IN",
        message:
          "Google is the only way to sign in to this account. Set a password first.",
      });
    }
    await this.prisma.userOAuthAccount.delete({
      where: { userId_provider: { userId, provider: AuthProvider.GOOGLE } },
    });
    this.logger.log({ userId }, "Google account unlinked");
    return this.signInMethods(userId);
  }

  async signInMethods(userId: string): Promise<SignInMethodsDto> {
    const auth = await this.prisma.userAuth.findUnique({
      where: { userId },
      select: {
        email: true,
        password: { select: { userId: true } },
        user: {
          select: {
            oauthAccounts: {
              where: { provider: AuthProvider.GOOGLE },
              select: { linkedAt: true },
            },
          },
        },
      },
    });
    if (!auth) throw new NotFoundException("User not found");
    const google = auth.user.oauthAccounts[0];
    return {
      email: auth.email,
      password: auth.password !== null,
      google: {
        linked: google !== undefined,
        linkedAt: google?.linkedAt.toISOString() ?? null,
      },
      googleAvailable: this.verifier.isConfigured(),
    };
  }

  // -------------------------------------------------------------------------

  private async verify(dto: GoogleIdTokenDto): Promise<GoogleIdentity> {
    try {
      return await this.verifier.verify(dto.idToken, dto.nonce);
    } catch (error) {
      if (error instanceof GoogleSignInDisabledError) {
        throw new ServiceUnavailableException({
          code: "GOOGLE_SIGN_IN_DISABLED",
          message: "Sign in with Google is not configured on this server",
        });
      }
      if (error instanceof GoogleEmailNotVerifiedError) {
        throw new UnauthorizedException({
          code: "GOOGLE_EMAIL_NOT_VERIFIED",
          message: "Your Google account's email address isn't verified",
        });
      }
      if (error instanceof GoogleUnavailableError) {
        throw new BadGatewayException({
          code: "GOOGLE_UNAVAILABLE",
          message: "Couldn't reach Google to check the sign-in. Try again.",
        });
      }
      if (error instanceof InvalidGoogleTokenError) {
        throw new UnauthorizedException({
          code: "INVALID_GOOGLE_TOKEN",
          message: "The Google sign-in couldn't be verified. Try again.",
        });
      }
      throw error;
    }
  }

  private async findLinkedUser(
    sub: string,
  ): Promise<{ userId: string; email: string } | null> {
    const link = await this.prisma.userOAuthAccount.findUnique({
      where: {
        provider_providerSubject: {
          provider: AuthProvider.GOOGLE,
          providerSubject: sub,
        },
      },
      select: {
        userId: true,
        user: { select: { auth: { select: { email: true } } } },
      },
    });
    if (!link) return null;
    return { userId: link.userId, email: link.user.auth?.email ?? "" };
  }

  private async createLink(userId: string, sub: string): Promise<void> {
    const linked = await this.findLinkedUser(sub);
    if (linked) {
      if (linked.userId === userId) return;
      throw new ConflictException({
        code: "GOOGLE_ACCOUNT_IN_USE",
        message: "This Google account is already linked to another account",
      });
    }
    try {
      await this.prisma.userOAuthAccount.create({
        data: { provider: AuthProvider.GOOGLE, providerSubject: sub, userId },
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        const now = await this.findLinkedUser(sub);
        if (now?.userId === userId) return;
        throw new ConflictException(
          now
            ? {
                code: "GOOGLE_ACCOUNT_IN_USE",
                message:
                  "This Google account is already linked to another account",
              }
            : {
                code: "GOOGLE_ALREADY_LINKED",
                message:
                  "A different Google account is already linked. Disconnect it first.",
              },
        );
      }
      throw error;
    }
  }

  /** User + UserAuth (no password) + the Google link, in one transaction. */
  private async createAccount(
    identity: GoogleIdentity,
    email: string,
  ): Promise<string> {
    const userId = randomUUID();
    const { firstName, lastName } = namesFrom(identity, email);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.create({ data: { userId, firstName, lastName } });
      await tx.userAuth.create({ data: { userId, email } });
      await tx.userOAuthAccount.create({
        data: {
          provider: AuthProvider.GOOGLE,
          providerSubject: identity.sub,
          userId,
        },
      });
    });
    return userId;
  }

  private async tokenFor(userId: string): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { userId },
      include: { auth: { select: { email: true } } },
    });
    return this.auth.issueToken(toUserProfileDto(user));
  }

  /** A short-lived JWT with its own audience, so it can't be used to sign in. */
  private signLinkToken(sub: string, email: string): Promise<string> {
    const payload: LinkTokenPayload = { typ: "google-link", gsub: sub, email };
    return this.jwt.signAsync(payload, {
      expiresIn: LINK_TOKEN_TTL_SECONDS,
      audience: this.linkAudience(),
    });
  }

  private linkAudience(): string {
    return `${this.config.get("JWT_AUDIENCE", { infer: true })}:google-link`;
  }
}

/** Names from the Google profile; falls back to the full name, then the email. */
export function namesFrom(
  identity: Pick<GoogleIdentity, "givenName" | "familyName" | "fullName">,
  email: string,
): { firstName: string; lastName: string } {
  const clip = (value: string) => value.trim().slice(0, NAME_MAX);
  if (identity.givenName) {
    return {
      firstName: clip(identity.givenName),
      lastName: clip(identity.familyName ?? ""),
    };
  }
  const parts = (identity.fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length > 0) {
    return {
      firstName: clip(parts[0] ?? ""),
      lastName: clip(parts.slice(1).join(" ")),
    };
  }
  return { firstName: clip(email.split("@")[0] ?? email), lastName: "" };
}
