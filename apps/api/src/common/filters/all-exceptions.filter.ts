import { randomUUID } from "node:crypto";

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { ErrorDetailDto, ErrorResponseDto } from "../dto/error-response.dto.js";
import { RateLimitExceededException } from "../rate-limit/rate-limit.js";

interface NormalizedError {
  statusCode: number;
  code: string;
  message: string;
  details?: ErrorDetailDto[];
}

const STATUS_CODES: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  405: "METHOD_NOT_ALLOWED",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  422: "UNPROCESSABLE_ENTITY",
  429: "TOO_MANY_REQUESTS",
  500: "INTERNAL_SERVER_ERROR",
  502: "BAD_GATEWAY",
  503: "SERVICE_UNAVAILABLE",
};

/**
 * pino-http assigns `request.id`; errors raised before it runs (e.g. invalid
 * JSON bodies) still get an id so every error response can be correlated.
 */
function resolveRequestId(
  request: Request & { id?: unknown },
  response: Response,
): string {
  if (typeof request.id === "string" && request.id) return request.id;
  const header = response.getHeader("X-Request-Id");
  if (typeof header === "string" && header) return header;
  const id = randomUUID();
  if (!response.headersSent) response.setHeader("X-Request-Id", id);
  return id;
}

function postgresCode(
  exception: Prisma.PrismaClientKnownRequestError,
): string | undefined {
  const meta = exception.meta as
    { driverAdapterError?: { cause?: { code?: unknown } } } | undefined;
  const code = meta?.driverAdapterError?.cause?.code;
  return typeof code === "string" ? code : undefined;
}

function codeForStatus(status: number): string {
  return (
    STATUS_CODES[status] ?? (status >= 500 ? "INTERNAL_SERVER_ERROR" : "ERROR")
  );
}

const INTERNAL_ERROR: NormalizedError = {
  statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
  code: "INTERNAL_SERVER_ERROR",
  message: "An unexpected error occurred",
};

/**
 * Converts every thrown error into the API's error envelope:
 * `{ success: false, error: { statusCode, code, message, details?, path, timestamp, requestId } }`.
 * Unexpected errors are logged in full but reported to clients generically.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request & { id?: unknown }>();
    const response = ctx.getResponse<Response>();

    const error = this.normalize(exception);
    const requestId = resolveRequestId(request, response);

    if (error.statusCode >= 500) {
      this.logger.error({ err: exception, requestId }, "Unhandled exception");
    }

    if (response.headersSent) return;
    if (
      exception instanceof RateLimitExceededException &&
      exception.retryAfter !== undefined
    ) {
      response.setHeader("Retry-After", exception.retryAfter);
    }

    const body: ErrorResponseDto = {
      success: false,
      error: {
        ...error,
        path: (request.originalUrl ?? request.url ?? "").split("?")[0] ?? "",
        timestamp: new Date().toISOString(),
        requestId,
      },
    };
    response.status(error.statusCode).json(body);
  }

  normalize(exception: unknown): NormalizedError {
    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.fromPrismaError(exception);
    }
    return this.fromHttpLikeError(exception) ?? INTERNAL_ERROR;
  }

  private fromHttpException(exception: HttpException): NormalizedError {
    const statusCode = exception.getStatus();
    const body = exception.getResponse();

    // 5xx errors we throw on purpose carry an explicit `code` (e.g.
    // DATABASE_UNAVAILABLE, USDA_UNAVAILABLE); their message is safe to show.
    // Any other 5xx is reported generically.
    if (statusCode >= 500) {
      const { code, message } =
        typeof body === "object" && body !== null
          ? (body as { code?: unknown; message?: unknown })
          : {};
      if (typeof code === "string" && typeof message === "string") {
        return { statusCode, code, message };
      }
      return { ...INTERNAL_ERROR, statusCode, code: codeForStatus(statusCode) };
    }

    if (typeof body === "string") {
      return { statusCode, code: codeForStatus(statusCode), message: body };
    }

    const { code, message, details } = body as {
      code?: unknown;
      message?: unknown;
      details?: unknown;
    };

    // Nest's built-in errors use `message: string[]` for multiple problems.
    const messages = Array.isArray(message) ? message.map(String) : undefined;

    return {
      statusCode,
      code: typeof code === "string" ? code : codeForStatus(statusCode),
      message:
        typeof message === "string"
          ? message
          : messages
            ? messages.join("; ")
            : exception.message,
      ...(Array.isArray(details)
        ? { details: details as ErrorDetailDto[] }
        : {}),
    };
  }

  private fromPrismaError(
    exception: Prisma.PrismaClientKnownRequestError,
  ): NormalizedError {
    // CHECK constraints (e.g. Food source-type rules) surface as a generic
    // driver-adapter error carrying Postgres code 23514. The failing row is
    // never echoed back.
    if (postgresCode(exception) === "23514") {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        code: "CHECK_CONSTRAINT_VIOLATION",
        message: "The data violates a database integrity rule",
      };
    }
    switch (exception.code) {
      case "P2002":
        return {
          statusCode: HttpStatus.CONFLICT,
          code: "UNIQUE_CONSTRAINT_VIOLATION",
          message: "A record with the same unique key already exists",
        };
      case "P2003":
        return {
          statusCode: HttpStatus.CONFLICT,
          code: "FOREIGN_KEY_VIOLATION",
          message:
            "The operation references a record that does not exist or is still referenced by other records",
        };
      case "P2025":
        return {
          statusCode: HttpStatus.NOT_FOUND,
          code: "NOT_FOUND",
          message: "Record not found",
        };
      default:
        return INTERNAL_ERROR;
    }
  }

  /** Errors from Express middleware (e.g. body-parser) carry an HTTP status. */
  private fromHttpLikeError(exception: unknown): NormalizedError | undefined {
    if (typeof exception !== "object" || exception === null) return undefined;
    const { status, statusCode, expose, type } = exception as {
      status?: unknown;
      statusCode?: unknown;
      expose?: unknown;
      type?: unknown;
    };
    const httpStatus = typeof status === "number" ? status : statusCode;
    if (
      typeof httpStatus !== "number" ||
      httpStatus < 400 ||
      httpStatus >= 500 ||
      expose !== true
    ) {
      return undefined;
    }
    const message =
      type === "entity.parse.failed"
        ? "Request body contains invalid JSON"
        : type === "entity.too.large"
          ? "Request body is too large"
          : "Bad request";
    return { statusCode: httpStatus, code: codeForStatus(httpStatus), message };
  }
}
