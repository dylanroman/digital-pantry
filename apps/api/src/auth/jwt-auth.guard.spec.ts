import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";

import { PrismaService } from "../prisma/prisma.service.js";
import { extractBearerToken, JwtAuthGuard } from "./jwt-auth.guard.js";

const USER_ID = "8f14e45f-ceea-4e7a-9c1b-6c5d2a1b3c4d";

function context(headers: Record<string, string> = {}) {
  const request: { headers: Record<string, string>; user?: unknown } = {
    headers,
  };
  const ctx = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { ctx, request };
}

function setup({ isPublic = false } = {}) {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(isPublic) };
  const jwt = { verifyAsync: jest.fn() };
  const prisma = { user: { findUnique: jest.fn() } };
  const guard = new JwtAuthGuard(
    reflector as unknown as Reflector,
    jwt as unknown as JwtService,
    prisma as unknown as PrismaService,
  );
  return { guard, jwt, prisma };
}

describe("JwtAuthGuard", () => {
  it("allows @Public() routes without a token", async () => {
    const { guard, jwt } = setup({ isPublic: true });
    await expect(guard.canActivate(context().ctx)).resolves.toBe(true);
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it("rejects a missing token", async () => {
    const { guard } = setup();
    await expect(guard.canActivate(context().ctx)).rejects.toThrow(
      new UnauthorizedException("Missing bearer token"),
    );
  });

  it("rejects an invalid or expired token", async () => {
    const { guard, jwt } = setup();
    jwt.verifyAsync.mockRejectedValue(new Error("jwt expired"));
    await expect(
      guard.canActivate(context({ authorization: "Bearer abc" }).ctx),
    ).rejects.toThrow(
      new UnauthorizedException("Invalid or expired access token"),
    );
  });

  it("rejects tokens whose subject is not a UUID or no longer exists", async () => {
    const { guard, jwt, prisma } = setup();
    jwt.verifyAsync.mockResolvedValue({ sub: "admin" });
    await expect(
      guard.canActivate(context({ authorization: "Bearer t" }).ctx),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    jwt.verifyAsync.mockResolvedValue({ sub: USER_ID });
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      guard.canActivate(context({ authorization: "Bearer t" }).ctx),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("attaches the user to the request for a valid token", async () => {
    const { guard, jwt, prisma } = setup();
    jwt.verifyAsync.mockResolvedValue({ sub: USER_ID });
    prisma.user.findUnique.mockResolvedValue({ userId: USER_ID });
    const { ctx, request } = context({ authorization: "Bearer good.token" });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(jwt.verifyAsync).toHaveBeenCalledWith("good.token");
    expect(request.user).toEqual({ userId: USER_ID });
  });
});

describe("extractBearerToken", () => {
  it.each([
    ["Bearer abc", "abc"],
    ["bearer abc", "abc"],
    ["  Bearer   abc  ", "abc"],
    ["Basic abc", undefined],
    ["Bearer", undefined],
    ["Bearer a b", undefined],
    [undefined, undefined],
  ])("%p -> %p", (header, expected) => {
    expect(extractBearerToken(header)).toBe(expected);
  });
});
