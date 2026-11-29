import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { isUUID } from "class-validator";

import type { AuthenticatedRequest } from "../common/decorators/current-user.decorator.js";
import { IS_PUBLIC_KEY } from "../common/decorators/public.decorator.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { AccessTokenPayload } from "./jwt-payload.js";

/**
 * Global guard: every route requires `Authorization: Bearer <token>` unless it
 * is marked with @Public(). Verifies signature, expiry, issuer and audience,
 * and that the user still exists.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractBearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedException("Missing bearer token");

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException("Invalid or expired access token");
    }

    if (typeof payload.sub !== "string" || !isUUID(payload.sub, "all")) {
      throw new UnauthorizedException("Invalid or expired access token");
    }

    const user = await this.prisma.user.findUnique({
      where: { userId: payload.sub },
      select: { userId: true },
    });
    if (!user)
      throw new UnauthorizedException("Invalid or expired access token");

    request.user = { userId: user.userId };
    return true;
  }
}

export function extractBearerToken(
  header: string | undefined,
): string | undefined {
  if (!header) return undefined;
  const [scheme, token, ...rest] = header.trim().split(/\s+/);
  if (rest.length > 0 || scheme?.toLowerCase() !== "bearer" || !token) {
    return undefined;
  }
  return token;
}
