# Digital Pantry Web

The Next.js front end for the [Digital Pantry API](../api/README.md). It's a separate app: it talks to the API over HTTP and shares no code with it (only the `@repo/ui` design system).

## Features

| Area             | What you can do                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account          | Sign up, log in, log out. Edit your first and last name.                                                                                                                                                                                                                                                                                                                                                                                  |
| Pantries         | See the pantries you own or belong to, with member and food counts. Create pantries. Accept or decline pending invites.                                                                                                                                                                                                                                                                                                                   |
| Pantry dashboard | Summary cards (foods, low stock, members). Search (name, brand, category, notes), filter (low stock, USDA, custom, USDA category) and sort foods. Each food shows its brand, source, category, serving size and note.                                                                                                                                                                                                                     |
| Quantities       | **+** adds one. **−** uses one through the API's consume endpoint; using the last of a food asks first, then removes it. **Edit** (or click the quantity) to set an exact decimal value and the item's note.                                                                                                                                                                                                                              |
| Adding foods     | **USDA search** (the default): search USDA FoodData Central's branded foods, see each hit's brand, category and serving, and add it; the API imports it the first time. Hits already in the database say **In catalog**. You can also add by **FoodData Central ID**, pick from **My catalog**, or create a **custom** food (brand, category, serving size, nutrients). Set the quantity and an optional note once for whichever you add. |
| Food details     | Nutrition per serving, brand, USDA category, serving size, FDC ID and import date.                                                                                                                                                                                                                                                                                                                                                        |
| Members (owner)  | Invite by email, revoke pending invites, remove members, rename or delete the pantry.                                                                                                                                                                                                                                                                                                                                                     |
| Members (member) | See who's in the pantry, manage its foods, leave the pantry.                                                                                                                                                                                                                                                                                                                                                                              |
| Foods            | Browse and search the catalog (all, created by me, USDA), filtered by USDA category. Create, edit (including category and nutrients) and delete your custom foods.                                                                                                                                                                                                                                                                        |

Categories are USDA FoodData Central's branded-food categories, loaded by the API; you can't make up your own. Pantry items have no expiration dates.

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

USDA search, and adding a USDA food that isn't in the database yet, need `FDC_API_KEY` in the API (see the API README). Without it, search shows an error, but foods already in the database, such as the seeded sample foods (IDs `9000001`–`9000008`), can still be added from **My catalog** or by ID. Searches run when you press Enter or **Search** (not on every keystroke), to save the key's USDA quota.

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

[`playwright.config.ts`](playwright.config.ts) starts the **built** API (port 4100) and web app (port 3100) against a separate database, `digital_pantry_web_e2e_test`, which is created, migrated and seeded automatically. It never touches your dev data. Each test registers its own users. USDA calls go to [`e2e/mock-fdc-server.mjs`](e2e/mock-fdc-server.mjs), a small stand-in for FoodData Central on port 4199, so no USDA API key or network access is needed.

The suite has 17 tests covering:

- sign-up, login, logout, and the redirect back to the page you wanted
- API validation errors and expired sessions
- USDA search (results, categories, **In catalog**, already-in-pantry), adding a hit with a quantity and note
- adding foods from your catalog, by FoodData Central ID, and as custom foods, and the duplicate-food message
- +/− quantities, editing the quantity and note (and clearing the note), and using the last of a food
- nutrition details, filters (source and category), search over notes, and rename/delete
- filtering the Foods catalog by USDA category
- invites (accept, revoke, leave) and the not-found page
- creating, editing and deleting custom foods, and editing your profile

You need Docker Postgres running (`pnpm --filter api db:up`) and Chromium installed (`pnpm --filter web exec playwright install chromium`).
