import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";

import { ActivityService } from "./activity.service.js";
import { extractBearerToken, JwtAuthGuard } from "./jwt-auth.guard.js";
import { SessionsService } from "./sessions.service.js";

const SESSION_ID = "5f0c8a52-3c1d-4a55-9a59-0f6d7d2a9b10";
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
  const sessions = { isActive: jest.fn() };
  const activity = { record: jest.fn().mockResolvedValue(undefined) };
  const guard = new JwtAuthGuard(
    reflector as unknown as Reflector,
    jwt as unknown as JwtService,
    sessions as unknown as SessionsService,
    activity as unknown as ActivityService,
  );
  return { guard, jwt, sessions, activity };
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

  it.each([
    ["no session (issued before sessions)", { sub: USER_ID }],
    ["a subject that isn't a UUID", { sub: "admin", sid: SESSION_ID }],
    ["a session that isn't a UUID", { sub: USER_ID, sid: "x" }],
  ])("rejects tokens with %s", async (_case, payload) => {
    const { guard, jwt, sessions } = setup();
    jwt.verifyAsync.mockResolvedValue(payload);
    sessions.isActive.mockResolvedValue(true);
    await expect(
      guard.canActivate(context({ authorization: "Bearer t" }).ctx),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(sessions.isActive).not.toHaveBeenCalled();
  });

  it("rejects tokens whose session has ended", async () => {
    const { guard, jwt, sessions, activity } = setup();
    jwt.verifyAsync.mockResolvedValue({ sub: USER_ID, sid: SESSION_ID });
    sessions.isActive.mockResolvedValue(false);
    await expect(
      guard.canActivate(context({ authorization: "Bearer t" }).ctx),
    ).rejects.toThrow(
      new UnauthorizedException("Invalid or expired access token"),
    );
    expect(activity.record).not.toHaveBeenCalled();
  });

  it("attaches the user and session to the request", async () => {
    const { guard, jwt, sessions, activity } = setup();
    jwt.verifyAsync.mockResolvedValue({ sub: USER_ID, sid: SESSION_ID });
    sessions.isActive.mockResolvedValue(true);
    const { ctx, request } = context({ authorization: "Bearer good.token" });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(jwt.verifyAsync).toHaveBeenCalledWith("good.token");
    expect(sessions.isActive).toHaveBeenCalledWith(SESSION_ID, USER_ID);
    expect(request.user).toEqual({ userId: USER_ID, sessionId: SESSION_ID });
    expect(activity.record).toHaveBeenCalledWith(USER_ID);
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
