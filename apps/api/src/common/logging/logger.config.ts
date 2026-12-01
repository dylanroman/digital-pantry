import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { Params } from "nestjs-pino";

import { LogLevel, NodeEnv } from "../../config/env.validation.js";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/** Reuse a well-formed incoming X-Request-Id, otherwise generate one. */
export function resolveRequestId(
  req: IncomingMessage,
  res: ServerResponse,
): string {
  const header = req.headers["x-request-id"];
  const id =
    typeof header === "string" && REQUEST_ID_PATTERN.test(header)
      ? header
      : randomUUID();
  res.setHeader("X-Request-Id", id);
  return id;
}

/**
 * Structured JSON logs (pretty-printed in development). Authorization headers,
 * cookies, and any password/token fields are redacted; request bodies are
 * never logged.
 */
export function buildLoggerParams(options: {
  nodeEnv: NodeEnv;
  level: LogLevel;
}): Params {
  return {
    pinoHttp: {
      level: options.level,
      genReqId: resolveRequestId,
      autoLogging: {
        ignore: (req) => req.url === "/health",
      },
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          'req.headers["x-web-api-secret"]',
          'res.headers["set-cookie"]',
          "*.password",
          "*.passwordHash",
          "*.accessToken",
        ],
        censor: "[REDACTED]",
      },
      serializers: {
        req: (req: {
          id: unknown;
          method: string;
          url: string;
          remoteAddress?: string;
        }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
          remoteAddress: req.remoteAddress,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      transport:
        options.nodeEnv === NodeEnv.Development
          ? { target: "pino-pretty", options: { singleLine: true } }
          : undefined,
    },
  };
}
