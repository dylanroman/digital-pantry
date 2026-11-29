import {
  ArgumentsHost,
  BadGatewayException,
  ServiceUnavailableException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";

import { RateLimitExceededException } from "../rate-limit/rate-limit.js";
import { Prisma } from "../../generated/prisma/client.js";
import { AllExceptionsFilter } from "./all-exceptions.filter.js";

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("db error", {
    code,
    clientVersion: "test",
  });

describe("AllExceptionsFilter", () => {
  const filter = new AllExceptionsFilter();

  beforeAll(() => {
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });

  it.each([
    [
      new NotFoundException("Pantry not found"),
      404,
      "NOT_FOUND",
      "Pantry not found",
    ],
    [new ForbiddenException("Nope"), 403, "FORBIDDEN", "Nope"],
    [new ConflictException("Dup"), 409, "CONFLICT", "Dup"],
    [
      new RateLimitExceededException("Slow down"),
      429,
      "TOO_MANY_REQUESTS",
      "Slow down",
    ],
  ])("maps %p", (exception, statusCode, code, message) => {
    expect(filter.normalize(exception)).toEqual({ statusCode, code, message });
  });

  it("keeps validation details", () => {
    const details = [
      { field: "email", messages: ["email must be a valid email address"] },
    ];
    expect(
      filter.normalize(
        new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details,
        }),
      ),
    ).toEqual({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
      details,
    });
  });

  it("joins Nest's array messages", () => {
    expect(filter.normalize(new BadRequestException(["a", "b"]))).toMatchObject(
      { message: "a; b" },
    );
  });

  it.each([
    ["P2002", 409, "UNIQUE_CONSTRAINT_VIOLATION"],
    ["P2003", 409, "FOREIGN_KEY_VIOLATION"],
    ["P2025", 404, "NOT_FOUND"],
    ["P2034", 500, "INTERNAL_SERVER_ERROR"],
  ])("maps Prisma %s to %d", (code, statusCode, errorCode) => {
    expect(filter.normalize(prismaError(code))).toMatchObject({
      statusCode,
      code: errorCode,
    });
  });

  it("maps Postgres CHECK violations to 400 without echoing row data", () => {
    const error = new Prisma.PrismaClientKnownRequestError(
      'violates check constraint "food_usda_branded_rules". Failing row contains (secret)',
      {
        code: "P2039",
        clientVersion: "test",
        meta: { driverAdapterError: { cause: { code: "23514" } } },
      },
    );
    expect(filter.normalize(error)).toEqual({
      statusCode: 400,
      code: "CHECK_CONSTRAINT_VIOLATION",
      message: "The data violates a database integrity rule",
    });
  });

  it("never leaks internal error messages", () => {
    const secret = new Error("connection string postgres://user:secret@db");
    expect(filter.normalize(secret)).toEqual({
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred",
    });
    expect(
      filter.normalize(new InternalServerErrorException("stack details")),
    ).toMatchObject({
      message: "An unexpected error occurred",
    });
  });

  it("keeps the code and message of deliberate 5xx errors", () => {
    expect(
      filter.normalize(
        new ServiceUnavailableException({
          code: "DATABASE_UNAVAILABLE",
          message: "Database is unreachable",
        }),
      ),
    ).toEqual({
      statusCode: 503,
      code: "DATABASE_UNAVAILABLE",
      message: "Database is unreachable",
    });
    expect(
      filter.normalize(
        new BadGatewayException({
          code: "USDA_UNAVAILABLE",
          message: "FDC down",
        }),
      ),
    ).toEqual({
      statusCode: 502,
      code: "USDA_UNAVAILABLE",
      message: "FDC down",
    });
  });

  it("handles exposed http-errors from Express middleware", () => {
    const tooLarge = Object.assign(new Error("request entity too large"), {
      status: 413,
      expose: true,
      type: "entity.too.large",
    });
    expect(filter.normalize(tooLarge)).toEqual({
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: "Request body is too large",
    });
  });

  it("writes the error envelope with path, timestamp, and request id", () => {
    const json = jest.fn();
    const response = {
      headersSent: false,
      status: jest.fn().mockReturnThis(),
      json,
      getHeader: jest.fn(),
      setHeader: jest.fn(),
    };
    const request = { id: "req-1", originalUrl: "/pantries/x?token=secret" };
    const host = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;

    filter.catch(new NotFoundException("Pantry not found"), host);

    expect(response.status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: {
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Pantry not found",
        path: "/pantries/x",
        timestamp: expect.any(String),
        requestId: "req-1",
      },
    });
  });
});
