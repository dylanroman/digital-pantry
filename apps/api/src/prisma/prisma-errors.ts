import { Prisma } from "../generated/prisma/client.js";

/** Prisma error codes the API handles explicitly. */
export const PrismaErrorCode = {
  UniqueConstraint: "P2002",
  ForeignKeyConstraint: "P2003",
  RecordNotFound: "P2025",
} as const;

export function isPrismaError(
  error: unknown,
  code: (typeof PrismaErrorCode)[keyof typeof PrismaErrorCode],
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}
