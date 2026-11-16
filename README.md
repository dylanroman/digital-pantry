# Digital Pantry

A pnpm + Turborepo monorepo for Digital Pantry: users keep shared pantries, invite household members, and track how much of each food they have, with USDA categories and notes, and add food by searching USDA, scanning a barcode or scanning a receipt. The API and the web front end are **separate apps**: the web app only talks to the API over HTTP.

> **Docs:** [`apps/api/README.md`](apps/api/README.md) is the canonical API reference, and [`apps/web/README.md`](apps/web/README.md) covers the front end.
>
> The API README covers setup, environment variables, authentication, every endpoint with request and response examples, error handling, testing and deployment. This page is only an overview.

## ERD

![Digital Pantry ERD](apps/api/docs/erd.jpeg)

The ERD source is [`apps/api/docs/erd.mmd`](apps/api/docs/erd.mmd) (Mermaid), the source of truth for the database; the image above is rendered from it. It is implemented in [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma). Version 2 lets `Food` be either a USDA branded food or a user-defined food; version 3 moves a food's serving size into its own `ServingSize` table; version 4 removes every nullable column (USDA and user-defined foods become `UsdaFood`/`UserFood` subtype tables, and brand moves to `FoodBrand`). The schema is in 3NF/BCNF; see the API README's Normalization section. Adding a food to a pantry by USDA `fdcId` looks it up locally first and imports it from USDA FoodData Central if missing. Version 5 adds USDA FoodData Central categories (`Category`, `FoodCategory`) and an optional note per pantry item (`PantryFoodNote`), still with no nullable columns. The web app's **Add food** dialog searches USDA's branded foods (`GET /usda/foods`) and adds a hit with a quantity and note. Pantry items have no expiration dates. Version 6 adds a local copy of USDA's ~440,000 current branded foods (loaded from USDA's bulk download with `pnpm --filter api db:load-usda`) for fast fuzzy search, **barcode scanning** and **receipt scanning**: receipts are read on the device with Tesseract.js, matched to foods, reviewed, and added in one step. Version 7 adds USDA's Foundation and SR Legacy datasets (about 8,200 generic foods such as "Bananas, raw"), so produce and other unbranded foods can be found and matched, with full nutrition. Version 8 saves a food's barcode on import, so you can **scan a package to use it up or remove it** from a pantry. Version 9 adds **Sign in with Google**: passwords move to their own table (Google-only accounts have none) and linked Google accounts are stored by Google's user id; an existing account is linked only after its owner proves it's theirs.

## What's inside

| Path                         | Package                   | Description                                                                  |
| ---------------------------- | ------------------------- | ---------------------------------------------------------------------------- |
| `apps/api`                   | `api`                     | NestJS 12 REST API, Prisma 7, PostgreSQL 18, argon2id + JWT auth (port 4000) |
| `apps/web`                   | `web`                     | Next.js 16 front end (port 3000); talks to the API from its server           |
| `packages/ui`                | `@repo/ui`                | Design system: Tailwind 4 tokens + accessible Radix-based components         |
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
pnpm db:load-usda <branded.zip> <foundation.zip> <sr_legacy.zip>   # optional, ~2.5 min
cd ../..
cp apps/web/.env.example apps/web/.env.local

pnpm dev                            # api :4000 (Swagger at /docs), web :3000
```

## Common commands (repository root)

| Command            | What it does                                                        |
| ------------------ | ------------------------------------------------------------------- |
| `pnpm dev`         | Runs every app in development mode                                  |
| `pnpm build`       | Builds every app                                                    |
| `pnpm lint`        | Lints every package                                                 |
| `pnpm check-types` | Type-checks every package                                           |
| `pnpm test`        | Unit tests                                                          |
| `pnpm test:e2e`    | API e2e tests + web browser tests (needs `pnpm --filter api db:up`) |
| `pnpm format`      | Prettier                                                            |

To target one package, use a filter, e.g. `pnpm turbo run dev --filter=api`. See the [Turborepo docs](https://turborepo.dev/docs) for filtering, caching and remote caching.
