import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";

import { extractBearerToken } from "../auth/jwt-auth.guard.js";
import { Public } from "../common/decorators/public.decorator.js";
import { AdminAuthService } from "./admin-auth.service.js";

export interface AuthenticatedAdmin {
  adminId: string;
  sessionId: string;
}

type AdminRequest = Request & { admin?: AuthenticatedAdmin };

/** Requires an admin's token; users' tokens don't work (see AdminOnly). */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly auth: AdminAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const token = extractBearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedException("Missing bearer token");
    request.admin = await this.auth.authenticate(token);
    return true;
  }
}

/** Admin routes: the admin guard instead of the users' one. */
export const AdminOnly = () =>
  applyDecorators(Public(), UseGuards(AdminAuthGuard));

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedAdmin => {
    const { admin } = ctx.switchToHttp().getRequest<AdminRequest>();
    if (!admin) throw new Error("CurrentAdmin used without AdminOnly");
    return admin;
  },
);
