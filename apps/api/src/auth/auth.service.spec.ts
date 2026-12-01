import {
  ConflictException,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";

import type { EnvironmentVariables } from "../config/env.validation.js";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { AuthService } from "./auth.service.js";
import { LoginAttemptsService } from "./login-attempts.service.js";
import { SessionsService } from "./sessions.service.js";

const USER_ID = "8f14e45f-ceea-4e7a-9c1b-6c5d2a1b3c4d";
const SESSION_ID = "5f0c8a52-3c1d-4a55-9a59-0f6d7d2a9b10";
const CREATED_AT = new Date("2026-10-25T12:00:00.000Z");

function setup() {
  const tx = {
    user: { create: jest.fn() },
    userAuth: { create: jest.fn() },
  };
  const prisma = {
    userAuth: { findUnique: jest.fn() },
    userPassword: { update: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(
      (fn: (client: typeof tx) => Promise<unknown>): Promise<unknown> => fn(tx),
    ),
  };
  const passwords = {
    hash: jest.fn().mockResolvedValue("$argon2id$hash"),
    verify: jest.fn(),
    needsRehash: jest.fn().mockReturnValue(false),
    verifyAgainstDummy: jest.fn().mockResolvedValue(undefined),
  };
  const attempts = {
    begin: jest.fn().mockResolvedValue(undefined),
    succeeded: jest.fn().mockResolvedValue(undefined),
  };
  const sessions = { create: jest.fn().mockResolvedValue(SESSION_ID) };
  const jwt = { signAsync: jest.fn().mockResolvedValue("signed.jwt.token") };
  const config = { get: jest.fn().mockReturnValue(900) };

  const service = new AuthService(
    prisma as unknown as PrismaService,
    passwords,
    attempts as unknown as LoginAttemptsService,
    sessions as unknown as SessionsService,
    jwt as unknown as JwtService,
    config as unknown as ConfigService<EnvironmentVariables, true>,
  );
  return { service, prisma, tx, passwords, attempts, sessions, jwt };
}

const registerDto = {
  email: "Ada@Example.com ",
  password: "Correct-Horse-42",
  firstName: "Ada",
  lastName: "Lovelace",
};

describe("AuthService", () => {
  beforeAll(() => {
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  });

  describe("register", () => {
    it("creates User, UserAuth and the password with the same UUID inside one transaction", async () => {
      const { service, prisma, tx, passwords, sessions, jwt } = setup();
      prisma.userAuth.findUnique.mockResolvedValue(null);
      tx.user.create.mockImplementation(({ data }) =>
        Promise.resolve({ ...data, createdAt: CREATED_AT }),
      );

      const result = await service.register(registerDto);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      const userId = tx.user.create.mock.calls[0][0].data.userId;
      expect(tx.userAuth.create).toHaveBeenCalledWith({
        data: {
          userId,
          email: "ada@example.com",
          password: { create: { passwordHash: "$argon2id$hash" } },
        },
      });
      expect(passwords.hash).toHaveBeenCalledWith("Correct-Horse-42");
      expect(sessions.create).toHaveBeenCalledWith(userId, 900);
      expect(jwt.signAsync).toHaveBeenCalledWith({
        sub: userId,
        sid: SESSION_ID,
      });
      expect(result).toEqual({
        accessToken: "signed.jwt.token",
        tokenType: "Bearer",
        expiresIn: 900,
        user: {
          userId,
          email: "ada@example.com",
          firstName: "Ada",
          lastName: "Lovelace",
          createdAt: CREATED_AT.toISOString(),
        },
      });
      expect(JSON.stringify(result)).not.toContain("argon2");
    });

    it("rejects an email that already exists", async () => {
      const { service, prisma, passwords } = setup();
      prisma.userAuth.findUnique.mockResolvedValue({ userId: USER_ID });
      await expect(service.register(registerDto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(passwords.hash).not.toHaveBeenCalled();
    });

    it("maps a unique-constraint race (P2002) to 409", async () => {
      const { service, prisma } = setup();
      prisma.userAuth.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "test",
        }),
      );
      await expect(service.register(registerDto)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe("login", () => {
    const authRow = {
      userId: USER_ID,
      email: "ada@example.com",
      password: { userId: USER_ID, passwordHash: "$argon2id$stored" },
      user: {
        userId: USER_ID,
        firstName: "Ada",
        lastName: "Lovelace",
        createdAt: CREATED_AT,
      },
    };

    it("returns a token for valid credentials (email normalized)", async () => {
      const { service, prisma, passwords } = setup();
      prisma.userAuth.findUnique.mockResolvedValue(authRow);
      passwords.verify.mockResolvedValue(true);

      const result = await service.login({
        email: " ADA@example.com",
        password: "Correct-Horse-42",
      });

      expect(prisma.userAuth.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: "ada@example.com" } }),
      );
      expect(passwords.verify).toHaveBeenCalledWith(
        "$argon2id$stored",
        "Correct-Horse-42",
      );
      expect(result.user.userId).toBe(USER_ID);
    });

    it("rejects a wrong password with 401", async () => {
      const { service, prisma, passwords, attempts } = setup();
      prisma.userAuth.findUnique.mockResolvedValue(authRow);
      passwords.verify.mockResolvedValue(false);
      await expect(
        service.login({ email: "ada@example.com", password: "nope" }),
      ).rejects.toThrow(new UnauthorizedException("Invalid email or password"));
      expect(attempts.begin).toHaveBeenCalledWith("ada@example.com");
      expect(attempts.succeeded).not.toHaveBeenCalled();
    });

    it("doesn't check the password after too many failures", async () => {
      const { service, prisma, passwords, attempts } = setup();
      prisma.userAuth.findUnique.mockResolvedValue(authRow);
      attempts.begin.mockRejectedValue(new Error("too many"));
      await expect(
        service.login({ email: "ada@example.com", password: "x" }),
      ).rejects.toThrow("too many");
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it("rejects an unknown email with the same 401 after a dummy hash check", async () => {
      const { service, prisma, passwords } = setup();
      prisma.userAuth.findUnique.mockResolvedValue(null);
      await expect(
        service.login({ email: "who@example.com", password: "x" }),
      ).rejects.toThrow(new UnauthorizedException("Invalid email or password"));
      expect(passwords.verifyAgainstDummy).toHaveBeenCalledWith("x");
    });

    it("rejects an account without a password (Google-only) like a wrong password", async () => {
      const { service, prisma, passwords } = setup();
      prisma.userAuth.findUnique.mockResolvedValue({
        ...authRow,
        password: null,
      });
      await expect(
        service.login({
          email: "ada@example.com",
          password: "Correct-Horse-42",
        }),
      ).rejects.toThrow(new UnauthorizedException("Invalid email or password"));
      expect(passwords.verifyAgainstDummy).toHaveBeenCalledWith(
        "Correct-Horse-42",
      );
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it("upgrades outdated hashes after a successful login", async () => {
      const { service, prisma, passwords } = setup();
      prisma.userAuth.findUnique.mockResolvedValue(authRow);
      passwords.verify.mockResolvedValue(true);
      passwords.needsRehash.mockReturnValue(true);
      await service.login({
        email: "ada@example.com",
        password: "Correct-Horse-42",
      });
      expect(prisma.userPassword.update).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        data: { passwordHash: "$argon2id$hash" },
      });
    });
  });

  describe("setPassword", () => {
    it("adds a hashed password", async () => {
      const { service, prisma } = setup();
      await service.setPassword(USER_ID, "Correct-Horse-42");
      expect(prisma.userPassword.create).toHaveBeenCalledWith({
        data: { userId: USER_ID, passwordHash: "$argon2id$hash" },
      });
    });

    it("refuses when the account already has one", async () => {
      const { service, prisma } = setup();
      prisma.userPassword.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "test",
        }),
      );
      await expect(
        service.setPassword(USER_ID, "Correct-Horse-42"),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
