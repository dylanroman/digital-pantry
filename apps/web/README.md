# Digital Pantry Web

The Next.js front end for the [Digital Pantry API](../api/README.md). It's a separate app: it talks to the API over HTTP and shares no code with it (only the `@repo/ui` design system).

## Features

| Area             | What you can do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account          | Sign up, log in, log out, or **continue with Google**. Password fields have a button to show what you typed. Edit your first and last name. On the Account page: connect or disconnect Google, and add a password to an account created with Google.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Pantries         | See the pantries you own or belong to, with member and food counts. Create pantries. Accept or decline pending invites.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Pantry dashboard | Summary cards (foods, low stock, members). Search (name, brand, category, notes), filter (low stock, USDA, custom, USDA category) and sort foods. Foods have short names (USDA's "Chicken, breast, boneless, skinless, raw" is **Chicken Breast**); press one for its attributes (Boneless, Skinless, Raw), USDA name and nutrition. Foods with the same short name also show what differs. Each food shows its brand, source, category, serving size and note.                                                                                                                                                                                                                                                                                                             |
| Quantities       | **+** adds one. **−** uses one through the API's consume endpoint; using the last of a food asks first, then removes it. **Edit** (or click the quantity) to set an exact decimal value and the item's note.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Adding foods     | **USDA search** (the default): search USDA FoodData Central's branded foods, see each hit's brand, category and serving, and add it; the API imports it the first time. Hits already in the database say **In catalog**. **Barcode**: scan with the camera, scan a photo, or type the number under the bars. You can also add by **FoodData Central ID**, pick from **My catalog**, or create a **custom** food (brand, category, serving size, nutrients). Set the quantity and an optional note once for whichever you add.                                                                                                                                                                                                                                               |
| Receipts         | **Scan receipt** on a pantry: take or choose a photo; it's read **on your device** with Tesseract.js (the photo is never uploaded). Item lines are matched to foods (remembered matches, printed UPCs, your catalog, then USDA) and shown for review: change a match, search for another, set quantities, skip lines. **Add N items** adds them all, adding to quantities already in the pantry. Confirmed lines are remembered for next time. You can also type or paste receipt lines.                                                                                                                                                                                                                                                                                    |
| Removing items   | **Remove items** on a pantry, with **Barcode** and **Voice** tabs. **Barcode**: scan a package (camera, photo or typed number) you're using up or throwing away. The matching item appears with **Use 1** and **Remove all**; the dialog stays open for the next scan. Works for branded USDA foods (they keep their barcode when imported).                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Voice            | A **Voice** tab in both **Add food** and **Remove items**. Say (or type) what you bought, like "a dozen eggs, 2 cans of black beans and some bananas", or what you used, like "2 eggs, half the milk and threw out the bananas". In **Add food**, each item is matched like a receipt line (foods already in the pantry first, then your catalog, foods you picked before, and USDA), with the same review: choose a different food, search, or change the quantity. In **Remove items**, each item is matched to the pantry with an amount ("finished", "threw out" or "we're out of" mean all of it; otherwise one, unless you say how much). If what you said sounds like the other dialog ("bought" vs "used"), it says so. Nothing changes until you confirm the list. |
| Grocery list     | A **Grocery list** tab with the foods that were used up or removed, grouped by pantry and shared with its members. Check items off, **Remove** one, or **Remove all** of a pantry's list (it asks first). Adding a food back to the pantry takes it off the list.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Recipes          | Recipes from the Wikibooks Cookbook. **Recommended recipes** picks varied ones for what's in a pantry, saying what each uses and what to buy (also on the pantry's page, and without ones you reported or rated 1–2 stars). **Hide recipes I'd need to buy ingredients for** leaves only ones the pantry has everything for (staples like salt and oil, and optional ingredients, don't count). All recipes are sorted by how much of each a pantry has ("You have 5 of 6"), with a title search. A recipe shows what you have and what's missing, **Add missing to grocery list**, safe cooking temperatures, a 1–5 star rating (the average shows from the first one) and **Report**. Each credits its Wikibooks page (CC BY-SA 4.0).                                     |
| Food details     | Nutrition per serving, brand, USDA category, serving size, FDC ID and import date.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Members (owner)  | Invite by email, revoke pending invites, remove members, rename or delete the pantry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Members (member) | See who's in the pantry, manage its foods, leave the pantry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Foods            | Browse and search the catalog (all, created by me, USDA), filtered by USDA category. Create, edit (including category and nutrients) and delete your custom foods.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Admin            | `/admin`, which nothing links to: totals, a searchable list of users, and logging out or deleting a user; retention charts; and recipes to look over (reported, held back, spot checks). It has its own login (see [Admin page](#admin-page)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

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
  - The API verifies the token and its session on every call, so logging out ends the session there too, and **Account → Log out everywhere** ends it on every device. A rejected token clears the cookie and sends you to log in again with a "session ended" notice.
  - Sessions aren't renewed, so you log in again when the token expires (`JWT_EXPIRES_IN_SECONDS` in the API, 15 minutes by default).
- **Rate limits.** The API limits logins per visitor, but only this server calls it, so [`lib/api/visitor.ts`](lib/api/visitor.ts) sends each visitor's IP with a secret both apps share (`WEB_API_SECRET`). Set it in production; without it, all visitors share one limit.
- **Safe redirects.** `?next=` after login only accepts same-site relative paths, which blocks open redirects.
- **Decimals.** Quantities stay exact decimal strings. The arithmetic in [`lib/decimal.ts`](lib/decimal.ts) uses integer thousandths, so 0.1 + 0.2 = 0.3.
- **Errors.** API validation errors appear next to the matching form field, other API errors appear as toasts, and inaccessible pantries show the 404 page (the API returns 404 for them).

## Structure

```
apps/web/
├── app/
│   ├── admin/                          Admin page and its login
│   ├── (auth)/login, (auth)/signup     Auth pages
│   ├── (app)/                          Signed-in area (header + nav)
│   │   ├── pantries/                   Pantry list, invites
│   │   ├── pantries/[pantryId]/        Pantry dashboard
│   │   ├── pantries/[pantryId]/receipt Receipt scanning
│   │   ├── foods/                      Catalog + custom foods
│   │   ├── grocery-list/               Foods to buy again
│   │   ├── recipes/                    Recipes for a pantry
│   │   └── account/                    Profile
│   ├── auth/expired/route.ts           Clears a rejected session cookie
│   ├── manifest.ts, icon.svg           Installable app (PWA)
│   └── error.tsx, not-found.tsx, global-error.tsx
├── components/                         UI (auth, pantries, pantry, groceries, foods, account)
├── hooks/use-action.ts                 Runs Server Actions with toasts
├── lib/
│   ├── api/                            API client (server-only), types, errors
│   ├── actions/                        Server Actions (auth, pantries, groceries, foods, account)
│   ├── auth/                           Session cookie + redirect rules
│   ├── receipt/parse.ts                Receipt text -> item lines (tested)
│   ├── receipt/ocr.ts                  On-device OCR (Tesseract.js)
│   ├── install/install.ts              Install prompt and instructions
│   ├── food-name.ts                    Short names and attributes of USDA foods
│   ├── voice/parse.ts                  Spoken text -> items, amounts, add/remove (tested)
│   ├── voice/speech.ts                 Speech to text (Web Speech API)
│   ├── barcode.ts                      Barcode scanning (ZXing)
│   └── decimal.ts                      Exact quantity math
├── scripts/copy-tesseract-assets.mjs   Copies OCR files into public/tesseract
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

| Variable         | Default                 | Description                                                                                      |
| ---------------- | ----------------------- | ------------------------------------------------------------------------------------------------ |
| `API_URL`        | `http://localhost:4000` | Base URL of the Digital Pantry API. Read only by the Next.js server.                             |
| `WEB_API_SECRET` | none                    | Shared with the API (same value there), so its rate limits count visitors. Set it in production. |

**For the best results, load the local USDA copy** in the API: Branded, Foundation and SR Legacy (`pnpm --filter api db:load-usda <zips>`, see the API README). Foundation and SR Legacy add generic foods like "Bananas, raw", so produce, meat and eggs on receipts match too. They show a **Generic** / **USDA generic** badge and import with full nutrition without a USDA key. Search and receipt matching suggest **Foundation Foods first** whenever one matches, then SR Legacy, then branded products. Then USDA search, barcode lookup and receipt matching run against Postgres, with no USDA rate limits. Without it, search and barcode lookup use the live USDA API and need `FDC_API_KEY`, and receipts only match foods already in the database. `FDC_API_KEY` also gives imported foods their nutrition; with the copy but no key, foods are added without nutrients.

Searches run when you press Enter or **Search** (not on every keystroke).

### Scanning on a phone

The camera and file inputs work on phones, but browsers only allow **live camera** scanning on a secure origin (HTTPS or `localhost`). Opening the dev server by LAN IP (`http://192.168.x.x:3000`) still lets you **scan a photo** and **take a receipt photo**, since those use the phone's normal photo picker. For live barcode scanning on a phone, use HTTPS, e.g. `pnpm --filter web exec next dev --experimental-https`.

Receipt OCR runs in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js). Its worker, WebAssembly engine and English data (about 15 MB, cached by the browser after the first scan) are copied from `node_modules` into `public/tesseract` by `scripts/copy-tesseract-assets.mjs`, which runs before `dev` and `build`. Nothing is fetched from a CDN. Barcodes (UPC-A, UPC-E, EAN-13, EAN-8) are read on the device by the browser's built-in `BarcodeDetector` where it exists (Chrome on Android, ChromeOS and macOS), and by [ZXing](https://github.com/zxing-js/browser) elsewhere (Safari, Firefox). For ZXing, [`lib/barcode.ts`](lib/barcode.ts) does extra work so small barcodes still scan:

- **Camera:** asks for an HD stream (1920×1080; phones otherwise default to 640×480, too few pixels for a small barcode) with continuous focus, and alternates between the whole frame and an enlarged crop of the middle, where the guide box is. The barcode doesn't need to fill the box.
- **Photos:** tries the whole photo at two sizes, then enlarged overlapping crops, so a small, sideways or slightly blurry barcode anywhere in the frame is found (usually in 0.1–0.2 s).

If a barcode won't scan, move closer, add light, or type the number under the bars.

Voice input uses the browser's built-in [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API): free, with no key or download. It works in Chrome, Edge, Samsung Internet and Safari, and like the camera it needs HTTPS (or `localhost`). Chrome-based browsers send the audio to Google to transcribe, and Safari to Apple (Siri or Dictation must be on). Firefox doesn't support it, so the dialog also takes typed text; the phone keyboard's microphone works there. [`lib/voice/parse.ts`](lib/voice/parse.ts) turns the words into items and amounts with simple English rules. Items are split at commas, "and", and wherever a new amount starts, so "one steak one soy sauce one mirin" is three items. For removing, it matches them against the pantry's own items. For adding, the API's receipt matcher finds the foods, and the food you confirm for a phrase ("eggs") is offered first next time. A suggestion missing some of the words (Corn Oil for "chili oil", when USDA has no chili oil) isn't ticked, and says it's only the closest match. Nothing changes until you confirm the list.

Tips for good receipt photos: lay the receipt flat, use even light, fill the frame with the item lines, and take two photos of a long receipt. If a line is misread, fix it under **Receipt text** and choose **Match again**.

## Admin page

Open `/admin` by typing the address. Admin logins are separate from user accounts and are created from the command line, which asks for the email and password without showing it:

```sh
pnpm --filter api admin:create                            # the local database
DATABASE_URL="$NEON_URL" pnpm --filter api admin:create   # another one
```

Run it again with the same email to change the password (that also logs the admin out everywhere). Admin logins last an hour, in their own httpOnly, `SameSite=Strict` cookie that's only sent to `/admin`. Not linking to the page only keeps it out of the way; the login is what protects it. Admins see accounts and totals, not what's in people's pantries.

**Retention** (`/admin/retention`) charts, by week and by day side by side: the share of users who come back in each period after joining, active users (new and returning), and a table by when people joined. A period counts for a user only once it's over, and only if use was already being recorded, so nothing from before that looks like users leaving. The API records the days each user is active (UTC), not what they do. The charts are plain HTML and SVG ([`components/admin/charts.tsx`](components/admin/charts.tsx)).

## Installing as an app

The site is a Progressive Web App: [`app/manifest.ts`](app/manifest.ts) and the icons let browsers install it from HTTPS (or `localhost`). New accounts (password or Google) first see a welcome with steps to get the app on an iPhone or Android phone; a `dp_welcome` cookie keeps it until it's closed. **Account → Get the phone app** has the same steps. Where the browser offers a prompt (Chrome, Edge and other Chromium browsers) there's also an install button. `proxy.ts` leaves the manifest public, because browsers fetch it without cookies.

There's no service worker, so the app needs a connection and always shows the latest deployment. On iPhone, a home-screen app has its own cookies, so you log in again there, and Safari's speech recognition may not work in it; type or use the keyboard's microphone instead.

The icon's source is [`app/icon.svg`](app/icon.svg). The PNGs in `public/icons` and `app/apple-icon.png` are rendered from it: the maskable and Apple ones without rounded corners, and the maskable one at `scale(1.1)` so it fits the circle Android may crop to.

## Appearance

- **Dark mode.** Account → Appearance: the device's theme (the default), light or dark. Every color in [`globals.css`](../../packages/ui/src/styles/globals.css) is `light-dark(light, dark)`, and `color-scheme` picks one, so components don't need `dark:` classes. A choice sets `data-theme` on `<html>`.
- **Grid or list.** The buttons beside a pantry's filters. The choice applies to every pantry.

Both are remembered per browser in cookies (`dp_theme`, `dp_pantry_view`; [`lib/preferences`](lib/preferences)), so the server sends pages already right and nothing flashes. They aren't deleted on logging out.

## Sign in with Google

Optional. Without the settings below, the Google buttons are hidden.

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an **OAuth client ID** of type **Web application** (set up the OAuth consent screen first if asked; the `openid`, `email` and `profile` scopes are enough).
2. Add an **Authorized redirect URI**: `http://localhost:3000/auth/google/callback` (and your production URL's `/auth/google/callback`).
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `apps/web/.env.local`, and the same `GOOGLE_CLIENT_ID` in `apps/api/.env`. Restart both apps.

How it works:

- **Continue with Google** goes to [`/auth/google/start`](app/auth/google/start/route.ts), which stores a random `state`, PKCE verifier and `nonce` in a 10-minute httpOnly cookie and redirects to Google.
- Google redirects back to [`/auth/google/callback`](app/auth/google/callback/route.ts). The server checks `state`, exchanges the code for an ID token (using the client secret, which never reaches the browser), and sends the token to the API, which verifies it.
- A **new email** gets a new account and is signed in. A **linked** Google account signs in.
- An email that **already has an account** goes to `/link-google`, where the user enters that account's password once to connect Google. Accounts are never linked by email alone, because emails aren't verified at sign-up.
- Accounts **created with Google don't need a password**. The Account page says so, and adding one is optional.
- Signed-in users can **Connect Google** on the Account page (the Google account must use the same email), **disconnect** it (only if the account has a password), and optionally **add a password** if they signed up with Google.

| Variable                                   | Description                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The OAuth client from Google Cloud Console                                                    |
| `APP_URL`                                  | Public URL used for the redirect URI. Defaults to the request's origin; set it behind a proxy |
| `GOOGLE_AUTH_URL`, `GOOGLE_TOKEN_URL`      | Google's endpoints. Only changed by the browser tests                                         |

## Scripts

| Command                                | What it does                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm --filter web dev`                | Dev server on port 3000                                                       |
| `pnpm --filter web build` / `start`    | Production build / server                                                     |
| `pnpm --filter web lint`               | ESLint (Next.js rules)                                                        |
| `pnpm --filter web check-types`        | Route types + `tsc`                                                           |
| `pnpm --filter web test`               | Unit tests (Vitest): decimals, redirects, API client, errors, receipt parsing |
| `pnpm turbo run test:e2e --filter=web` | Browser tests (Playwright). Builds both apps first                            |

### Browser tests

[`playwright.config.ts`](playwright.config.ts) starts the **built** API (port 4100) and web app (port 3100) against a separate database, `digital_pantry_web_e2e_test`, which is created, migrated and seeded automatically. It never touches your dev data. Each test registers its own users. USDA calls go to [`e2e/mock-fdc-server.mjs`](e2e/mock-fdc-server.mjs), a small stand-in for FoodData Central on port 4199, so no USDA API key or network access is needed. The API also loads small samples of USDA's Branded, Foundation and SR Legacy downloads as its local copy.

The suite has 59 tests covering:

- logging out ends the session (a copied cookie stops working), logging out everywhere, and waiting after too many wrong passwords
- sign-up, login, logout, and the redirect back to the page you wanted
- Sign in with Google against [`e2e/mock-google-server.mjs`](e2e/mock-google-server.mjs), a fake Google that signs real RS256 ID tokens: signing up and back in, an existing account confirming its password to link, connecting (wrong email refused) and disconnecting on the Account page, a Google-only account adding a password, and cancelled or unverified sign-ins
- API validation errors and expired sessions
- USDA search (results, categories, **In catalog**, already-in-pantry), adding a hit with a quantity and note
- adding foods from your catalog, by FoodData Central ID, and as custom foods, and the duplicate-food message
- +/− quantities, editing the quantity and note (and clearing the note), and using the last of a food
- nutrition details, filters (source and category), search over notes, and rename/delete
- filtering the Foods catalog by USDA category
- adding by barcode number (unknown, invalid and found barcodes)
- scanning barcode photos: phone-sized photos with a small, far, sideways or blurry barcode, drawn by [`e2e/barcode-image.ts`](e2e/barcode-image.ts)
- live camera scanning, with Chromium's fake camera playing a video of a barcode that fills only a quarter or a fifth of the frame
- scanning a package to use one, then scanning it again (without the leading zero) to remove it
- adding by voice with a fake speech recognizer (an item already in the pantry is topped up, new ones come from the catalog and USDA), items said without "and", and a partial match that isn't ticked
- removing by voice with a fake speech recognizer (several items and amounts, and a blocked microphone), and typing instead when the browser has no voice input (in Add food, which points to Remove items), choosing a match by hand and changing amounts
- recipes: recommendations, matching a pantry, adding what's missing to the grocery list (and off when it's bought), rating, and reports that hide a recipe until an admin approves it
- the admin page: its own login and logout, that users can't open it and nothing links to it, finding, logging out and deleting a user, and the retention charts
- short food names, and their attributes when pressed
- the list view, on computers and small phones, and dark mode (chosen, or from the device)
- installing: the manifest and icons load signed out, Chrome reports no installability errors, the install button, the iPhone and Android steps, and the welcome after signing up
- the grocery list: removed and used-up foods appear, checking is saved, removing one and all, and adding a food back takes it off
- receipts: pasting lines, matching, searching for a different food, skipping lines, quantities, adding, and the remembered match plus "In pantry: 2 → 3" on the next scan
- **real OCR**: a rendered receipt image is read by Tesseract.js in the browser and matched
- produce from a receipt ("BANANAS") matched to USDA generic foods, with serving and nutrition from the local copy, and Foundation foods first in USDA search
- invites (accept, revoke, leave) and the not-found page
- creating, editing and deleting custom foods, and editing your profile

You need Docker Postgres running (`pnpm --filter api db:up`) and Chromium installed (`pnpm --filter web exec playwright install chromium`).
