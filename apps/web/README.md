# Digital Pantry Web

The Next.js front end for the [Digital Pantry API](../api/README.md). It's a separate app: it talks to the API over HTTP and shares no code with it (only the `@repo/ui` design system).

## Features

| Area             | What you can do                                                                                                                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account          | Sign up, log in, log out. Edit your first and last name.                                                                                                                                                                          |
| Pantries         | See the pantries you own or belong to, with member and food counts. Create pantries. Accept or decline pending invites.                                                                                                           |
| Pantry dashboard | Summary cards (foods, low stock, members). Search, filter (low stock, USDA, custom) and sort foods. Each food shows its brand, source and serving size.                                                                           |
| Quantities       | **+** adds one. **−** uses one through the API's consume endpoint; using the last of a food asks first, then removes it. Click a quantity to set an exact decimal value.                                                          |
| Adding foods     | **Search** the catalog. Add by **USDA FoodData Central ID**: the API looks for it in the database first and imports it from USDA if missing. Or create a **custom** food (brand, serving size, nutrients) and add it in one step. |
| Food details     | Nutrition per serving, brand, serving size, FDC ID and import date.                                                                                                                                                               |
| Members (owner)  | Invite by email, revoke pending invites, remove members, rename or delete the pantry.                                                                                                                                             |
| Members (member) | See who's in the pantry, manage its foods, leave the pantry.                                                                                                                                                                      |
| Foods            | Browse and search the catalog (all, created by me, USDA). Create, edit (including nutrients) and delete your custom foods.                                                                                                        |

The **Owner** role, **Member** role, "low stock" (1 or fewer left) and all permission checks come from the API. The UI only hides actions you can't perform; the API enforces them.

## How it works

```
Browser ──(HTML / Server Actions)──▶ Next.js server ──(fetch + Bearer token)──▶ Digital Pantry API
                 httpOnly cookie: dp_session
```

- **Backend-for-frontend.** Only the Next.js server talks to the API. Pages are Server Components that fetch data; mutations are [Server Actions](lib/actions). The API URL is a server-side setting (`API_URL`), so there's no CORS setup.
- **Session.** Logging in stores the API's JWT in an **httpOnly, SameSite=Lax** cookie (`Secure` in production) that expires with the token, so browser JavaScript never sees the token.
  - [`proxy.ts`](proxy.ts) (Next 16's replacement for middleware) only checks whether the cookie exists, to redirect quickly.
  - The API verifies the token on every call. A rejected token clears the cookie and sends you to log in again with a "session ended" notice.
  - The API has no refresh tokens, so you log in again when the token expires (`JWT_EXPIRES_IN_SECONDS` in the API, 15 minutes by default).
- **Safe redirects.** `?next=` after login only accepts same-site relative paths, which blocks open redirects.
- **Decimals.** Quantities stay exact decimal strings. The arithmetic in [`lib/decimal.ts`](lib/decimal.ts) uses integer thousandths, so 0.1 + 0.2 = 0.3.
- **Errors.** API validation errors appear next to the matching form field, other API errors appear as toasts, and inaccessible pantries show the 404 page (the API returns 404 for them).

## Structure

```
apps/web/
├── app/
│   ├── (auth)/login, (auth)/signup     Auth pages
│   ├── (app)/                          Signed-in area (header + nav)
│   │   ├── pantries/                   Pantry list, invites
│   │   ├── pantries/[pantryId]/        Pantry dashboard
│   │   ├── foods/                      Catalog + custom foods
│   │   └── account/                    Profile
│   ├── auth/expired/route.ts           Clears a rejected session cookie
│   └── error.tsx, not-found.tsx, global-error.tsx
├── components/                         UI (auth, pantries, pantry, foods, account)
├── hooks/use-action.ts                 Runs Server Actions with toasts
├── lib/
│   ├── api/                            API client (server-only), types, errors
│   ├── actions/                        Server Actions (auth, pantries, foods, account)
│   ├── auth/                           Session cookie + redirect rules
│   └── decimal.ts                      Exact quantity math
├── e2e/                                Playwright browser tests
└── proxy.ts                            Optimistic route protection
```

UI components (buttons, dialogs, tabs, …) and the colour, type and spacing tokens live in [`packages/ui`](../../packages/ui). They're built on Radix UI and Tailwind CSS 4.

## Setup

Prerequisites: the API running (see [`apps/api/README.md`](../api/README.md)), Node.js ≥ 24, pnpm 11.

```bash
pnpm install                       # from the repository root
cp apps/web/.env.example apps/web/.env.local
pnpm --filter api db:up            # PostgreSQL (if not already running)
pnpm dev                           # API on :4000 and web on :3000
```

Open <http://localhost:3000>, create an account, and add a pantry.

| Variable  | Default                 | Description                                                          |
| --------- | ----------------------- | -------------------------------------------------------------------- |
| `API_URL` | `http://localhost:4000` | Base URL of the Digital Pantry API. Read only by the Next.js server. |

To add foods by USDA ID, the API needs `FDC_API_KEY` (see the API README). Foods already in the database, such as the seeded sample foods (IDs `9000001`–`9000008`), work without it.

## Scripts

| Command                                | What it does                                                 |
| -------------------------------------- | ------------------------------------------------------------ |
| `pnpm --filter web dev`                | Dev server on port 3000                                      |
| `pnpm --filter web build` / `start`    | Production build / server                                    |
| `pnpm --filter web lint`               | ESLint (Next.js rules)                                       |
| `pnpm --filter web check-types`        | Route types + `tsc`                                          |
| `pnpm --filter web test`               | Unit tests (Vitest): decimals, redirects, API client, errors |
| `pnpm turbo run test:e2e --filter=web` | Browser tests (Playwright). Builds both apps first           |

### Browser tests

[`playwright.config.ts`](playwright.config.ts) starts the **built** API (port 4100) and web app (port 3100) against a separate database, `digital_pantry_web_e2e_test`, which is created, migrated and seeded automatically. It never touches your dev data. Each test registers its own users. USDA lookups use seeded foods, so no USDA API key or network access is needed.

The suite has 15 tests covering:

- sign-up, login, logout, and the redirect back to the page you wanted
- API validation errors and expired sessions
- adding foods by search, by USDA ID, and as custom foods
- +/− quantities, setting an exact quantity, and using the last of a food
- nutrition details, filters, and rename/delete
- invites (accept, revoke, leave) and the not-found page
- creating, editing and deleting custom foods, and editing your profile

You need Docker Postgres running (`pnpm --filter api db:up`) and Chromium installed (`pnpm --filter web exec playwright install chromium`).
