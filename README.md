# Digital Pantry

A pnpm + Turborepo monorepo for the Digital Pantry backend. On this branch (`separate-api-front`) the frontend apps have been split out, so the repo holds the API and shared packages. Users keep shared pantries, invite household members, and track how much of each food they have.

> **API documentation:** [`apps/api/README.md`](apps/api/README.md) is the canonical reference. It covers setup, environment variables, authentication, every endpoint with request and response examples, error handling, testing and deployment. This page is only an overview.

## ERD

![Digital Pantry ERD](apps/api/docs/erd.jpeg)

The ERD source is [`apps/api/docs/erd.mmd`](apps/api/docs/erd.mmd) (Mermaid), the source of truth for the database; the image above is rendered from it. It is implemented in [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma). Version 2 lets `Food` be either a USDA branded food or a user-defined food; version 3 moves a food's serving size into its own `ServingSize` table; version 4 removes every nullable column (USDA and user-defined foods become `UsdaFood`/`UserFood` subtype tables, and brand moves to `FoodBrand`). The schema is in 3NF/BCNF; see the API README's Normalization section. Adding a food to a pantry by USDA `fdcId` looks it up locally first and imports it from USDA FoodData Central if missing. The original ERD is kept at [`apps/api/docs/erd-original.jpeg`](apps/api/docs/erd-original.jpeg).

## What's inside

| Path                         | Package                   | Description                                                                  |
| ---------------------------- | ------------------------- | ---------------------------------------------------------------------------- |
| `apps/api`                   | `api`                     | NestJS 12 REST API, Prisma 7, PostgreSQL 18, argon2id + JWT auth (port 4000) |
| `packages/ui`                | `@repo/ui`                | Shared React components                                                      |
| `packages/eslint-config`     | `@repo/eslint-config`     | Shared ESLint configs (the API extends `base`)                               |
| `packages/typescript-config` | `@repo/typescript-config` | Shared `tsconfig` presets                                                    |

## Quick start

Prerequisites: Node.js ≥ 24, pnpm 11 (`corepack enable`), Docker.

```bash
pnpm install                        # all workspaces; also generates the Prisma client

cd apps/api
cp .env.example .env                # then set a real JWT_SECRET
cp .env.test.example .env.test
pnpm db:up                          # PostgreSQL on localhost:5433
pnpm db:migrate:deploy
pnpm db:seed
cd ../..

pnpm dev                            # api :4000 (Swagger at /docs)
```

## Common commands (repository root)

| Command            | What it does                                           |
| ------------------ | ------------------------------------------------------ |
| `pnpm dev`         | Runs every app in development mode                     |
| `pnpm build`       | Builds every app                                       |
| `pnpm lint`        | Lints every package                                    |
| `pnpm check-types` | Type-checks every package                              |
| `pnpm test`        | Unit tests                                             |
| `pnpm test:e2e`    | API end-to-end tests (needs `pnpm --filter api db:up`) |
| `pnpm format`      | Prettier                                               |

To target one package, use a filter, e.g. `pnpm turbo run dev --filter=api`. See the [Turborepo docs](https://turborepo.dev/docs) for filtering, caching and remote caching.
