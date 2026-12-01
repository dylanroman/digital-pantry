import { plainToInstance, Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsOptional,
  IsUrl,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from "class-validator";

export enum NodeEnv {
  Development = "development",
  Test = "test",
  Production = "production",
}

export const LOG_LEVELS = [
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const toBoolean = ({ value }: { value: unknown }): unknown => {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase();
  if (["true", "1", "yes"].includes(normalized)) return true;
  if (["false", "0", "no", ""].includes(normalized)) return false;
  return value;
};

/**
 * Every environment variable the API reads. Validated once at startup;
 * the process refuses to boot when anything is missing or malformed.
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 4000;

  @IsString()
  @Matches(/^postgres(ql)?:\/\/.+/, {
    message: "DATABASE_URL must be a postgresql:// connection string",
  })
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32, { message: "JWT_SECRET must be at least 32 characters" })
  JWT_SECRET!: string;

  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(86_400)
  JWT_EXPIRES_IN_SECONDS = 900;

  @IsString()
  @IsNotEmpty()
  JWT_ISSUER = "digital-pantry-api";

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE = "digital-pantry-clients";

  @IsString()
  @IsNotEmpty()
  CORS_ORIGINS = "http://localhost:3000";

  @IsIn(LOG_LEVELS)
  LOG_LEVEL: LogLevel = "info";

  @Transform(toBoolean)
  @IsBoolean()
  SWAGGER_ENABLED = true;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_RATE_LIMIT_TTL_SECONDS = 60;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_RATE_LIMIT_MAX = 10;

  @Transform(toBoolean)
  @IsBoolean()
  TRUST_PROXY = false;

  /**
   * Shared with the web app (the same value there). Requests that carry it
   * are from the web server, whose visitor's IP is used for rate limits.
   * Optional: without it, all web visitors share the web server's limits.
   */
  @Transform(({ value }: { value: unknown }) =>
    value === "" ? undefined : value,
  )
  @IsOptional()
  @IsString()
  @MinLength(32, { message: "WEB_API_SECRET must be at least 32 characters" })
  WEB_API_SECRET?: string;

  /**
   * api.data.gov key for USDA FoodData Central. Optional: without it, adding a
   * food by fdcId only works for USDA foods already in the database.
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  )
  @IsOptional()
  @IsString()
  FDC_API_KEY?: string;

  @IsUrl({ require_tld: false, protocols: ["https", "http"] })
  FDC_API_BASE_URL = "https://api.nal.usda.gov/fdc/v1";

  @Type(() => Number)
  @IsInt()
  @Min(1000)
  @Max(60_000)
  FDC_TIMEOUT_MS = 20_000;

  /**
   * OAuth client id from Google Cloud Console. Optional: without it, the
   * "Sign in with Google" endpoints return 503 GOOGLE_SIGN_IN_DISABLED.
   * The API only verifies Google ID tokens, so it never needs the secret.
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  )
  @IsOptional()
  @IsString()
  GOOGLE_CLIENT_ID?: string;

  /** Google's public signing keys (overridden in browser tests). */
  @IsUrl({ require_tld: false, protocols: ["https", "http"] })
  GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

  /** Accepted `iss` values of Google ID tokens, comma-separated. */
  @IsString()
  @IsNotEmpty()
  GOOGLE_ISSUERS = "https://accounts.google.com,accounts.google.com";
}

const PLACEHOLDER_SECRET_PATTERN = /change-me/i;

/** Used by ConfigModule.forRoot({ validate }). Throws on invalid configuration. */
export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config);
  const errors = validateSync(env, { skipMissingProperties: false });

  const messages = errors.flatMap((error) =>
    Object.values(error.constraints ?? {}),
  );

  if (
    env.NODE_ENV === NodeEnv.Production &&
    typeof env.JWT_SECRET === "string" &&
    PLACEHOLDER_SECRET_PATTERN.test(env.JWT_SECRET)
  ) {
    messages.push("JWT_SECRET must be changed from the example value");
  }

  if (messages.length > 0) {
    // Only constraint messages are reported: never echo variable values.
    throw new Error(
      `Invalid environment configuration:\n - ${messages.join("\n - ")}`,
    );
  }

  return env;
}

export function parseCorsOrigins(value: string): string[] | "*" {
  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return origins.includes("*") ? "*" : origins;
}
