import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

/** Identity attached to the request by JwtAuthGuard. */
export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
}

export type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      // Only reachable if a route forgot to be protected; fail closed.
      throw new Error("CurrentUser used on a route without authentication");
    }
    return request.user;
  },
);
