# Digital Pantry API

> **This is the canonical API documentation.** The [repository README](../../README.md) gives a monorepo overview and links here.

## Contents

1. [Project overview](#1-project-overview)
2. [ERD diagram](#2-erd-diagram)
3. [Technology stack](#3-technology-stack)
4. [Project structure](#4-project-structure)
5. [Environment variables](#5-environment-variables)
6. [Installation](#6-installation)
7. [Database setup](#7-database-setup)
8. [Migration commands](#8-migration-commands)
9. [Seed commands](#9-seed-commands)
10. [Running the API](#10-running-the-api)
11. [Authentication](#11-authentication)
12. [Complete API request reference](#12-complete-api-request-reference)
13. [Error handling](#13-error-handling)
14. [Testing](#14-testing)
15. [Swagger documentation](#15-swagger-documentation)
16. [Deployment notes](#16-deployment-notes)

---

## 1. Project overview

The Digital Pantry API is the backend for the Digital Pantry app. Users register, create pantries, invite other users to share them, and keep track of how much of each food is in a pantry. Foods are either **USDA branded foods** (read-only; `fdc_id` and `last_synced_at` are meant for a USDA FoodData Central sync, which doesn't exist yet) or **user-defined foods** that users create for themselves. Both kinds can be stocked in pantries, with an optional **note** per pantry item. Foods can have a **category** from USDA FoodData Central's branded-food categories. Brands, nutrients, units and categories are read-only lookups, and `GET /usda/foods` searches USDA's branded foods so users can find what to add. A **local copy of USDA's ~440,000 current branded foods plus ~8,200 generic foods** (Foundation and SR Legacy, e.g. "Bananas, raw") (loaded from USDA's bulk download with `pnpm db:load-usda`) makes that search, **barcode lookup** and **receipt matching** fast and free of USDA rate limits, and `POST /pantries/:pantryId/foods/bulk` adds a whole receipt at once.

Key behaviour:

- **Authentication** is handled by the app: argon2id password hashes and short-lived JWT bearer tokens. Users can also **sign in with Google**: a new email gets a new account, and a Google account can be linked to an existing account with the same email once its owner confirms the password (or connects it while signed in).
- **Authorization** is checked in the service layer. Pantry owners manage their pantry, its members and its invites. Every member (owner included) can view the pantry and manage its foods. Anyone else gets `404`, so they can't tell whether the pantry exists.
- Quantities are stored as **PostgreSQL `DECIMAL`** and returned as strings (`"2.500"`) so no precision is lost.
- Successful responses use one format (`{ success, data, meta? }`) and errors use another (`{ success: false, error }`). The [Error handling](#13-error-handling) section shows both.

---

## 2. ERD diagram

![Digital Pantry ERD](docs/erd.jpeg)

The ERD source is [`docs/erd.mmd`](docs/erd.mmd) (Mermaid). It is the source of truth for the database. [`docs/erd.jpeg`](docs/erd.jpeg) is rendered from it with `pnpm docs:erd`, which needs Docker. [`prisma/schema.prisma`](prisma/schema.prisma) implements it with the ERD's table and column names (snake_case). The API's JSON uses camelCase (`user_id` → `userId`).

**No column in the database is nullable.** Optional information is a missing row in a 1 : 0..1 table, never a `NULL` (an e2e test checks `information_schema` for this).

| ERD entity                                                                             | Table                            | Keys and constraints                                                                                                                                                                  | Relationships                                                                                          |
| -------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `UserAuth`                                                                             | `user_auth`                      | PK `user_id` (FK → `user`), **unique** `email`                                                                                                                                        | 1:1 with `User` (same UUID)                                                                            |
| `UserPassword`                                                                         | `user_password`                  | PK **and** FK `user_id` → `user_auth`, `password_hash` (argon2id)                                                                                                                     | optional password (1 : 0..1); Google-only users have none                                              |
| `UserOAuthAccount`                                                                     | `user_oauth_account`             | **composite PK** (`provider`, `provider_subject`), FK `user_id` → `user`, **unique** (`user_id`, `provider`), `linked_at`                                                             | a linked Google account, identified by Google's user id (`sub`)                                        |
| `User`                                                                                 | `user`                           | PK `user_id`                                                                                                                                                                          | owns many `Pantry`; member of many via `PantryMember`; creates many `UserFood`                         |
| `Pantry`                                                                               | `pantry`                         | PK `pantry_id`, FK `owner_id` → `user`                                                                                                                                                | has members, invites, foods                                                                            |
| `PantryMember`                                                                         | `pantry_member`                  | **composite PK** (`user_id`, `pantry_id`), both FKs                                                                                                                                   | join table User ⇄ Pantry                                                                               |
| `PantryInvite`                                                                         | `pantry_invite`                  | **composite PK** (`user_id`, `pantry_id`), FK `invited_by` → `user`, `status` enum                                                                                                    | `user_id` = invited user, `invited_by` = inviter                                                       |
| `PantryFood`                                                                           | `pantry_food`                    | **composite PK** (`pantry_id`, `food_id`), both FKs, `quantity DECIMAL(12,3)` (CHECK ≥ 0)                                                                                             | join table Pantry ⇄ Food                                                                               |
| `Food`                                                                                 | `food`                           | PK `food_id`, `food_name`, `source_type` enum, `created_at`; **unique** (`food_id`, `source_type`)                                                                                    | supertype: exactly one `UsdaFood` **or** `UserFood`                                                    |
| `UsdaFood`                                                                             | `usda_food`                      | PK `food_id`; FK (`food_id`, `source_type`) → `food`; `source_type` = `USDA_BRANDED`; **unique** `fdc_id` (> 0); `last_synced_at`; `data_type` (`BRANDED`, `FOUNDATION`, `SR_LEGACY`) | subtype for USDA FoodData Central foods                                                                |
| `UserFood`                                                                             | `user_food`                      | PK `food_id`; FK (`food_id`, `source_type`) → `food`; `source_type` = `USER_DEFINED`; FK `created_by` → `user`                                                                        | subtype for user-defined foods                                                                         |
| `FoodBrand`                                                                            | `food_brand`                     | PK **and** FK `food_id` → `food`, FK `brand_id` → `brand`                                                                                                                             | optional brand (1 : 0..1)                                                                              |
| `PantryFoodNote`                                                                       | `pantry_food_note`               | PK **and** FK (`pantry_id`, `food_id`) → `pantry_food`, `note` (CHECK 1–500 characters)                                                                                               | optional note on a pantry item (1 : 0..1)                                                              |
| `GroceryItem`                                                                          | `grocery_item`                   | PK (`pantry_id`, `food_id`), FK → `pantry`, FK → `food`, `checked` (default `false`)                                                                                                  | a pantry's grocery list: foods taken out of it                                                         |
| `GroceryIngredient`                                                                    | `grocery_ingredient`             | PK (`pantry_id`, `ingredient_id`), FKs, `checked`                                                                                                                                     | an ingredient a recipe needs, on a pantry's grocery list                                               |
| `Ingredient`, `IngredientAlias`                                                        | `ingredient`, `ingredient_alias` | PK `ingredient_id`, unique `ingredient_name`, `is_staple`; PK `alias`, FK                                                                                                             | what recipes call for, and the names foods are matched by                                              |
| `Recipe`                                                                               | `recipe`                         | PK `recipe_id`, unique `source_page_id`, `source_revision_id`, `source_title`, `title`, `status`, `required_count`, `loaded_at`                                                       | a Wikibooks Cookbook page                                                                              |
| `RecipeFact`, `RecipeLine`, `RecipeLineIngredient`, `RecipeTemperature`, `RecipeIssue` | `recipe_*`                       | keyed by `recipe_id` (and `kind`, `position`, ...)                                                                                                                                    | a recipe's details, lines, what each line needs, safe temperatures, and why it was held                |
| `RecipeReview`                                                                         | `recipe_review`                  | PK/FK `recipe_id`, `reviewed_revision_id`, `reviewed_at`                                                                                                                              | approved by an admin (that version)                                                                    |
| `RecipeRating`, `RecipeReport`                                                         | `recipe_rating`, `recipe_report` | PK (`recipe_id`, `user_id`), FKs; `stars` (CHECK 1–5); `reason`                                                                                                                       | one rating and one report per user                                                                     |
| `UserSession`                                                                          | `user_session`                   | PK `session_id`, FK `user_id` → `user`, `created_at`, `expires_at`                                                                                                                    | a login that hasn't been ended                                                                         |
| `UserActiveDay`                                                                        | `user_active_day`                | PK (`user_id`, `active_on`), FK `user_id` → `user`                                                                                                                                    | a day (UTC) the user used the app                                                                      |
| `RateLimitWindow`                                                                      | `rate_limit_window`              | PK `window_key` (keyed hash), `request_count`, `resets_at`                                                                                                                            | requests counted against a limit; not related to other tables                                          |
| `Admin`                                                                                | `admin`                          | PK `admin_id`, unique `email`, `password_hash`, `created_at`                                                                                                                          | a login for the admin page; not a user                                                                 |
| `AdminSession`                                                                         | `admin_session`                  | PK `session_id`, FK `admin_id` → `admin`, `expires_at`                                                                                                                                | an admin login that hasn't been ended                                                                  |
| `ServingSize`                                                                          | `serving_size`                   | PK **and** FK `food_id` → `food`, `amount DECIMAL(10,3)` (CHECK > 0), FK `unit_id` → `unit`                                                                                           | optional serving size (1 : 0..1)                                                                       |
| `FoodBarcode`                                                                          | `food_barcode`                   | PK **and** FK `food_id` → `food`, `gtin` (CHECK: 14 digits, indexed)                                                                                                                  | optional barcode (1 : 0..1), set when a branded USDA food is imported                                  |
| `FoodCategory`                                                                         | `food_category`                  | PK **and** FK `food_id` → `food`, FK `category_id` → `category`                                                                                                                       | optional USDA category (1 : 0..1)                                                                      |
| `Category`                                                                             | `category`                       | PK `category_id`, **unique** `category_name`                                                                                                                                          | a USDA FoodData Central branded-food category; categorizes many foods                                  |
| `Brand`                                                                                | `brand`                          | PK `brand_id`                                                                                                                                                                         | brands many foods (through `FoodBrand`)                                                                |
| `FoodNutrient`                                                                         | `food_nutrient`                  | **composite PK** (`food_id`, `nutrient_id`), both FKs, `amount DECIMAL(14,4)`                                                                                                         | join table Food ⇄ Nutrient                                                                             |
| `Nutrient`                                                                             | `nutrient`                       | PK `nutrient_id`, FK `unit_id` → `unit`                                                                                                                                               | measured in a `Unit`                                                                                   |
| `FdcProduct`                                                                           | `fdc_product`                    | PK `fdc_id` (> 0), `food_name`, `data_type`                                                                                                                                           | one USDA food in the local copy: branded, Foundation or SR Legacy (not a `food` until someone adds it) |
| `FdcProductBrand`                                                                      | `fdc_product_brand`              | PK **and** FK `fdc_id` → `fdc_product`, `brand_name`                                                                                                                                  | optional brand (1 : 0..1)                                                                              |
| `FdcProductGtin`                                                                       | `fdc_product_gtin`               | PK **and** FK `fdc_id`, **unique** `gtin` (CHECK: 14 digits)                                                                                                                          | optional barcode (1 : 0..1)                                                                            |
| `FdcProductCategory`                                                                   | `fdc_product_category`           | PK **and** FK `fdc_id`, FK `category_id` → `category`                                                                                                                                 | optional USDA category (1 : 0..1)                                                                      |
| `FdcProductServing`                                                                    | `fdc_product_serving`            | PK **and** FK `fdc_id`, `amount DECIMAL(10,3)` (CHECK > 0), `unit_name`                                                                                                               | optional serving size (1 : 0..1)                                                                       |
| `FdcNutrient`                                                                          | `fdc_nutrient`                   | PK `nutrient_id` (USDA's id), `nutrient_name`, `unit_name`                                                                                                                            | a nutrient as USDA numbers it                                                                          |
| `FdcProductNutrient`                                                                   | `fdc_product_nutrient`           | **composite PK** (`fdc_id`, `nutrient_id`), both FKs, `amount DECIMAL(14,4)` (CHECK ≥ 0)                                                                                              | a generic food's nutrient amount per 100 g                                                             |
| `ReceiptLineMatch`                                                                     | `receipt_line_match`             | **composite PK** (`user_id`, `line_key`), FK `food_id` → `food`, `confirmed_at`; `line_key` CHECK 1–100 characters                                                                    | a receipt line a user confirmed as a food                                                              |
| `Unit`                                                                                 | `unit`                           | PK `unit_id`                                                                                                                                                                          | referenced by `ServingSize.unit_id` and `Nutrient.unit_id`                                             |

All primary keys are `UUID`, except the local USDA copy, which is keyed by USDA's integer `fdc_id`. They default to `gen_random_uuid()`, except where the key is also a foreign key (`user_auth`, the food subtypes, `food_brand`, `food_category`, `serving_size`, `pantry_food_note`). Timestamps are `TIMESTAMPTZ(3)`. `user.created_at` and `food.created_at` default to `now()`.

### Food: supertype and subtypes

A food is either a USDA FoodData Central branded food or a user-defined food:

| `source_type`  | Subtype row | Subtype columns                          |
| -------------- | ----------- | ---------------------------------------- |
| `USDA_BRANDED` | `usda_food` | `fdc_id` (unique, > 0), `last_synced_at` |
| `USER_DEFINED` | `user_food` | `created_by` → `user`                    |

How the database enforces it:

- **The type matches the subtype.** Each subtype references `food` by (`food_id`, `source_type`), and its own `source_type` is pinned by a CHECK (`usda_food_is_usda`, `user_food_is_user_defined`). A `usda_food` row can only attach to a USDA food, so **a food can never be both kinds**, and a food's type can't change while it has a subtype row.
- **Every food has its subtype.** The deferred constraint trigger `food_requires_subtype` checks at commit that each new food has its `usda_food` or `user_food` row. It raises a check violation (`CHECK_CONSTRAINT_VIOLATION`) if not. Because it's deferred, the supertype and subtype rows can be inserted in either order in one transaction.
- **The subtype is the food's identity.** The deferred triggers `usda_food_deletes_food` and `user_food_deletes_food` delete the food when its subtype row goes away. Deleting a food cascades to its subtype, brand, category, serving size and nutrient rows.

`PantryFood` points to `Food`, so pantries hold both kinds. The API still returns one flat food object (`fdcId`, `lastSyncedAt`, `createdBy`, `brand`, `category`, `servingSize`), assembled from these tables. Fields that don't apply to a food are `null` in JSON.

### Normalization

The schema is in **3NF, and in fact BCNF**: in every table, every determinant is a candidate key.

- **Entity tables:** the primary key determines every other column, and there are no dependencies between non-key columns. `user_auth` has two candidate keys, `user_id` and `email`; `usda_food` has two, `food_id` and `fdc_id`; `category` has two, `category_id` and `category_name`.
- **Join tables:** `pantry_member`, `pantry_food` and `food_nutrient` only carry columns that depend on the whole composite key.
- **1 : 0..1 tables** (`food_brand`, `food_category`, `serving_size`, `usda_food`, `user_food`): their key is `food_id`, and every column depends on it. `pantry_food_note`'s key is (`pantry_id`, `food_id`), and `note` depends on the whole key: it describes one food in one pantry, so it can't live on `food`.
- **Local USDA copy** (`fdc_product*`): every column depends on `fdc_id`, and `gtin` is a second candidate key of `fdc_product_gtin`. Search uses the materialized view `fdc_product_search` (lowercased name + brand, with a `pg_trgm` index), so no derived search column is stored in a base table. The view isn't a table, so it doesn't affect normalization or the no-NULL check. The copy is kept separate from `food`/`usda_food` on purpose: it's replaceable reference data, while `food` holds what users actually stock.
- **`fdc_nutrient` / `fdc_product_nutrient`**: a nutrient's name and unit depend only on `nutrient_id`, so they're stored once in `fdc_nutrient` instead of on every amount; `amount` depends on the whole key (`fdc_id`, `nutrient_id`).
- **`data_type`** on `usda_food` and `fdc_product` is a plain attribute of the food (which USDA dataset it came from), determined by the key.
- **`receipt_line_match`**: `food_id` and `confirmed_at` depend on the whole key (`user_id`, `line_key`): the same line can mean different foods to different users.
- **Category names** are stored once, in `category`. A food points to its category by id, so renaming or correcting a category touches one row.
- **`source_type`** appears in the supertype and in each subtype. That repetition is deliberate (the "discriminator" pattern): in the subtypes it's fixed by a CHECK, and the composite foreign key keeps it identical to the parent's. It's what lets the database guarantee one subtype per food.
- **Pantry ownership** is stored as `pantry.owner_id`, and the owner is also inserted into `pantry_member` (assumption 7). That's a deliberate convenience for "list my pantries" and "list members" queries, not a functional dependency, so it doesn't break 3NF.

### History

| Version | Change                                                                                                                                        | Migration                                                          |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| v1      | Original hand-drawn ERD                                                                                                                       | `20261025095028_init`, `20261025095053_pantry_food_quantity_check` |
| v2      | `Food` supports USDA and user-defined foods: `source_type`, `created_by`, `created_at`; `fdc_id`, `brand_id` and serving size become optional | `20261025110327_food_source_type_and_user_defined_foods`           |
| v3      | Serving size moves to its own `ServingSize` table (one per food)                                                                              | `20261025120000_serving_size_table`                                |
| v4      | No nullable columns: `UsdaFood`/`UserFood` subtypes, brand moves to `FoodBrand`, `last_synced_at` becomes required                            | `20261025130000_food_subtypes_no_nulls`                            |
| v5      | USDA categories (`Category`, `FoodCategory`) and pantry item notes (`PantryFoodNote`); no nullable columns added                              | `20261114120000_categories_and_pantry_notes`                       |
| v6      | Local copy of USDA branded foods (`FdcProduct` + 1:0..1 tables) and remembered receipt matches (`ReceiptLineMatch`)                           | `20261114200000_fdc_products_and_receipt_matches`                  |
| v7      | USDA Foundation and SR Legacy (generic) foods: `data_type` on `UsdaFood`/`FdcProduct`, `FdcNutrient`, `FdcProductNutrient`                    | `20261115090000_usda_generic_foods`                                |
| v8      | A food's barcode (`FoodBarcode`), for scanning packages out of a pantry                                                                       | `20261115120000_food_barcodes`                                     |
| v9      | Sign in with Google: the password moves to `UserPassword` (1 : 0..1), linked Google accounts in `UserOAuthAccount`                            | `20261115150000_google_sign_in`                                    |
| v10     | The grocery list (`GroceryItem`): foods taken out of a pantry                                                                                 | `20261130120000_grocery_list`                                      |
| v11     | Login sessions (`UserSession`) and shared request counts (`RateLimitWindow`)                                                                  | `20261130190000_sessions_and_rate_limits`                          |
| v12     | Admin logins (`Admin`, `AdminSession`), separate from users                                                                                   | `20261130230000_admin`                                             |
| v13     | The days users were active (`UserActiveDay`), for retention charts                                                                            | `20261201100000_user_activity`                                     |
| v14     | Recipes, ratings and reports, and ingredients on the grocery list                                                                             | `20261201200000_recipes`                                           |

Each migration copies existing data into the new structure before dropping old columns.

### Delete behaviour

| Foreign key                                                                                              | On delete     | Reason                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `user_auth.user_id → user`                                                                               | CASCADE       | Credentials can't outlive the user                                                                                                        |
| `user_password.user_id → user_auth`, `user_oauth_account.user_id → user`                                 | CASCADE       | A password and linked Google accounts go with their user                                                                                  |
| `pantry.owner_id → user`                                                                                 | CASCADE       | A user's pantries are deleted with the user                                                                                               |
| `pantry_member.*`, `pantry_invite.*`, `pantry_food.pantry_id`                                            | CASCADE       | Deleting a pantry or user removes its join rows                                                                                           |
| `pantry_food.food_id → food`                                                                             | **NO ACTION** | Foods in a pantry can't be deleted. Checked late, so deleting a user can remove their own pantries and their own foods together           |
| `usda_food`, `user_food`, `food_brand`, `food_category`, `serving_size` `.food_id → food`                | CASCADE       | A food's subtype and optional rows go with it                                                                                             |
| `pantry_food_note → pantry_food`                                                                         | CASCADE       | A note goes with its pantry item (removing the food, or deleting the pantry)                                                              |
| `grocery_item → pantry`, `grocery_item → food`                                                           | CASCADE       | The list goes with its pantry; a deleted custom food comes off the lists                                                                  |
| `user_session → user`                                                                                    | CASCADE       | Deleting a user ends their sessions                                                                                                       |
| `user_active_day → user`                                                                                 | CASCADE       | Deleting a user deletes their activity                                                                                                    |
| `recipe_* → recipe`, `recipe_rating`/`recipe_report → user`, `grocery_ingredient → pantry`, `ingredient` | CASCADE       | A recipe's parts, and a user's ratings and reports, go with them                                                                          |
| `admin_session → admin`                                                                                  | CASCADE       | Deleting an admin ends their sessions                                                                                                     |
| `food_category.category_id → category`                                                                   | **RESTRICT**  | Categories in use can't be deleted                                                                                                        |
| `user_food.created_by → user`                                                                            | CASCADE       | A user's foods go with them (the trigger then deletes the `food`). If one is still in someone else's pantry, deleting the user is refused |
| `food_brand.brand_id`, `serving_size.unit_id`, `nutrient.unit_id`                                        | **RESTRICT**  | Catalog rows in use can't be deleted                                                                                                      |
| `food_nutrient.food_id → food`                                                                           | CASCADE       | A food's nutrient rows go with it                                                                                                         |
| `food_nutrient.nutrient_id → nutrient`                                                                   | **RESTRICT**  | Nutrients in use can't be deleted                                                                                                         |
| `fdc_product_*.fdc_id → fdc_product`                                                                     | CASCADE       | Reloading a dataset deletes its `fdc_product` rows, which clears their optional and nutrient rows                                         |
| `fdc_product_nutrient.nutrient_id → fdc_nutrient`                                                        | **RESTRICT**  | Nutrients in use can't be deleted                                                                                                         |
| `fdc_product_category.category_id → category`                                                            | **RESTRICT**  | Categories in use can't be deleted                                                                                                        |
| `receipt_line_match.user_id → user`, `.food_id → food`                                                   | CASCADE       | A remembered match goes with its user or food                                                                                             |

### ERD assumptions

The ERD leaves some details open. These are the choices made:

1. **Invite status values.** The ERD only says `enum`. The values are `PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED` (Postgres enum `invite_status`).
2. **No nullable columns** (v4). Optional data (brand, serving size) and type-specific data (`fdc_id`, `last_synced_at`, `created_by`) live in 1 : 0..1 tables.
3. **Brand is optional** (a `food_brand` row). The sample seed foods all have one; unbranded ones use a `Generic` brand.
4. **Decimal precision.** `pantry_food.quantity` is `DECIMAL(12,3)`, `serving_size.amount` is `DECIMAL(10,3)`, and `food_nutrient.amount` is `DECIMAL(14,4)`.
5. **Strings** are Postgres `TEXT`. The API limits length (names ≤ 100 characters, email ≤ 254).
6. **The 1:1 User/UserAuth link** is enforced by `user_auth.user_id` being both the primary key and a foreign key to `user.user_id`. Registration writes both rows with the same UUID in one transaction.
7. **The owner is also a member.** Creating a pantry inserts the owner into `pantry_member` in the same transaction, so membership lists include the owner. The owner can't be removed from the pantry.
8. **One invite row per user per pantry.** The composite key `(user_id, pantry_id)` allows only one. Re-inviting someone who declined, was revoked or left reuses that row, sets it back to `PENDING`, and updates `invited_by`.
9. **Revoking keeps history.** `DELETE /pantries/:pantryId/invites/:userId` sets `status = REVOKED` instead of deleting the row.
10. **Quantity at zero.** `PATCH` may set a quantity to `0` and the row is kept. The consume endpoint deletes the row when the quantity reaches exactly `0`. No extra "empty" column was added, because the ERD has none.
11. **Non-negative quantity** is also enforced in the database, with `CHECK (quantity >= 0)` in a second migration. Prisma can't express CHECK constraints in the schema.
12. **No refresh-token table**, because none is in the ERD. See [Authentication](#11-authentication).
13. **Directly adding members isn't supported.** Users join only by accepting an invite, so nobody is added to a pantry without agreeing. `POST /pantries/:pantryId/members` doesn't exist.
14. **Indexes.** Extra indexes were added for foreign-key lookups, name sorting and `food.source_type`. The only tables and columns beyond the original ERD are the ones the ERD revisions add (see [History](#history)).
15. **Serving size and unit go together.** In the database this is structural (both `ServingSize` columns are `NOT NULL`, `amount > 0`). The API reports a `VALIDATION_ERROR` if a request would leave only one of `servingSize`/`servingSizeUnitId` set.
16. **Who sees user-defined foods.** The creator, plus members of any pantry that contains the food (so shared pantries show everyone's foods). Everyone else gets `404`. Only the creator can edit or delete one, and USDA foods are read-only through the API.
17. **Deleting a user-defined food** is refused (`409`) while it is in any pantry. Its `food_nutrient` rows are deleted with it.
18. **Seed foods are `USDA_BRANDED`.** They stand in for FoodData Central branded foods, but the values are sample data (fictional `fdc_id` range).
19. **`last_synced_at` is required** (v4). A `usda_food` row only exists because the food was imported, so it always has an import or sync time. Seeded foods use the time the seed ran, and v4's migration used `created_at` for foods that had never been synced.
20. **Categories come only from USDA** (v5). `category` is loaded from USDA FoodData Central's branded-food data (see [Seed commands](#9-seed-commands)), and USDA imports may add other categories USDA uses. There is no endpoint to create one, and `POST`/`PATCH /foods` only accept an existing `categoryId`.
21. **No expiration dates.** Pantry items track quantity and an optional note only.
22. **One product per barcode in the local copy** (v6). USDA's download keeps every version of a product (2.0M rows for ~443K barcodes). The loader keeps the newest version per barcode (by `available_date`, then `fdc_id`) and skips discontinued and non-US products, leaving about 440K.
23. **Remembered receipt matches are shared carefully.** You always get your own confirmed matches first. Other users' confirmed matches are suggested only when they're USDA foods, never someone's custom food.
24. **Bulk add adds to quantities.** `POST /pantries/:pantryId/foods` still refuses a food that's already in the pantry (`409`); the bulk endpoint adds the amount to it instead, since a receipt means you bought more.
25. **`source_type = USDA_BRANDED` means "imported from USDA"** (v7). The name predates generic foods. Renaming an enum value would ripple through triggers, CHECKs, the API and the web app, so `usda_food.data_type` says which dataset a USDA food is from instead.
26. **Generic foods' serving** (v7). Foundation and SR Legacy foods have no serving size, only household portions ("1 medium banana = 118 g") and nutrients per 100 g. The serving is a "medium" portion, else a standard serving ("NLEA serving"), else the first portion, else 100 g. Nutrients are converted to that serving on import.
27. **Generic foods use USDA's food groups as categories** (v7), e.g. "Fruits and Fruit Juices". They're a different, broader USDA list than the 186 branded-food categories; the loader adds them to `category`.
28. **Foundation duplicates.** Foundation lists some foods more than once (separate analyses of "Strawberries, raw"); the loader keeps the newest per name.
29. **Foundation Foods first.** Wherever a Foundation food matches a search or a receipt line, it's suggested before SR Legacy and branded foods (USDA's current, lab-analyzed data). Matches people confirmed before still come first, and so does a printed barcode.
30. **Accounts are never linked by email alone** (v9). The API doesn't verify emails at registration, so someone could register a victim's email before the victim ever signs in with Google. Linking Google to an existing account therefore needs proof of that account: its password (`/auth/google/link-with-password`) or being signed in to it (`/auth/google/link`). The Google account's email must also be verified by Google and equal the account's email.
31. **Google accounts are matched by Google's user id (`sub`)**, not by email, because a Google account's email can change.

---

## 3. Technology stack

| Concern          | Choice                                                            |
| ---------------- | ----------------------------------------------------------------- |
| Runtime          | Node.js ≥ 24                                                      |
| Language         | TypeScript 6.0 (this package; the rest of the monorepo uses TS 7) |
| Framework        | NestJS 12 (Express 5 platform)                                    |
| Database         | PostgreSQL 18 (Docker Compose for local development)              |
| ORM              | Prisma 7.10 with the `@prisma/adapter-pg` driver adapter          |
| Password hashing | `argon2` (argon2id, m=19 MiB, t=2, p=1)                           |
| Auth tokens      | `@nestjs/jwt` (HS256 JWT access tokens)                           |
| Validation       | `class-validator` + `class-transformer`, global `ValidationPipe`  |
| API docs         | `@nestjs/swagger` (OpenAPI 3)                                     |
| Rate limiting    | `RateLimitGuard` (`src/common/rate-limit`, in PostgreSQL)         |
| Security headers | `helmet`                                                          |
| Logging          | `nestjs-pino` (structured JSON, pretty in development)            |
| Tests            | Jest 30 + ts-jest, Supertest                                      |
| Lint/format      | ESLint 10 + typescript-eslint (type-aware), Prettier              |
| Monorepo         | pnpm workspaces + Turborepo                                       |

> **Why TypeScript 6 here?** NestJS 12's CLI, `@nestjs/swagger`, `ts-jest` and `typescript-eslint` all use the TypeScript compiler's JavaScript API and decorator metadata, which TypeScript 7 (the native compiler) doesn't provide. Only `apps/api` uses `typescript@6.0.3`. The Next.js apps keep TypeScript 7.

---

## 4. Project structure

```
apps/api/
├── docs/
│   ├── erd.mmd                      # ERD source (Mermaid): source of truth for the schema
│   ├── erd.jpeg                     # ERD rendered from erd.mmd (pnpm docs:erd)
├── docker-compose.yml               # Local PostgreSQL 18 on host port 5433
├── docker/postgres/init/            # Creates the digital_pantry_test database on first start
├── prisma/
│   ├── schema.prisma                # Data model (matches the ERD)
│   ├── migrations/                  # SQL migrations (see ERD history)
│   ├── data/usda-branded-food-categories.json  # USDA category list (generated, see Seed commands)
│   ├── fdc-products-loader.ts       # Loads USDA's branded-food download into fdc_product* (also used by tests)
│   ├── csv.ts                       # Streaming CSV parser
│   ├── seed.ts                      # `pnpm db:seed` entry point
│   ├── seed-catalog.ts              # Idempotent catalog upserts (also used by e2e tests)
│   └── seed-data.ts                 # Sample units, brands, nutrients, foods (fixed UUIDs)
├── prisma.config.ts                 # Prisma CLI config: schema, migrations, seed, DATABASE_URL
├── src/
│   ├── main.ts                      # Bootstrap
│   ├── app.module.ts                # Config, logging, rate limits, global pipe/filter/interceptor
│   ├── app.setup.ts                 # Helmet, CORS, trust proxy, Swagger (shared with e2e tests)
│   ├── config/env.validation.ts     # Environment-variable schema + validation
│   ├── prisma/                      # PrismaService (pg driver adapter), Prisma error helpers
│   ├── common/
│   │   ├── decorators/              # @Public(), @CurrentUser()
│   │   ├── dto/                     # Pagination + error response DTOs
│   │   ├── filters/                 # AllExceptionsFilter (error envelope)
│   │   ├── interceptors/            # ResponseEnvelopeInterceptor (success envelope)
│   │   ├── logging/                 # pino configuration, request ids, redaction
│   │   ├── pipes/                   # ParseUuidPipe
│   │   ├── swagger/                 # Envelope-aware Swagger decorators
│   │   ├── utils/                   # Decimal + email normalization helpers
│   │   └── validation/              # ValidationPipe factory, @IsDecimalAmount
│   ├── auth/                        # /auth/*, PasswordService (argon2id), JwtAuthGuard
│   ├── users/                       # /users/me
│   ├── pantries/                    # /pantries/*, /invites/*, PantryAccessService
│   │   ├── members/  invites/  foods/
│   ├── catalog/                     # /brands, /nutrients, /units, /categories (read-only)
│   │   ├── categories/              # USDA category-name normalization
│   │   └── foods/                   # /foods: USDA + user-defined foods, visibility rules
│   │   ├── products/                # Local USDA copy: fuzzy search, barcode lookup, GTIN helpers
│   │       └── usda/                # FoodData Central client, /usda/foods search + barcode, find-or-import by fdcId
│   ├── receipts/                    # /receipts/match, abbreviation expansion, remembered matches
│   ├── health/                      # /health
│   └── generated/prisma/            # Generated Prisma client (git-ignored)
├── scripts/render-erd.mjs           # Renders docs/erd.mmd to docs/erd.jpeg
├── scripts/build-usda-categories.ts # Rebuilds the USDA category list from FDC's CSV download
├── scripts/load-usda.ts             # `pnpm db:load-usda`: loads the local USDA copy (any dataset)
├── test/                            # Supertest e2e suites, helpers, global setup
│   └── fixtures/                    # Real FDC API response, and small Branded / Foundation / SR Legacy samples
├── .env.example                     # Development environment template
├── .env.test.example                # E2E test environment template
└── turbo.json                       # Package-level Turborepo task config
```

---

## 5. Environment variables

All variables are checked when the app starts (`src/config/env.validation.ts`). If any are missing or invalid, the API won't boot, and the error lists the problems without printing their values. Real environment variables override values in `.env` files.

| Variable                      | Required | Default                                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | -------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                    | no       | `development`                                     | `development`, `test`, or `production`. Picks `.env` vs `.env.test`, pretty logs, and production checks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `PORT`                        | no       | `4000`                                            | HTTP port.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DATABASE_URL`                | **yes**  | —                                                 | PostgreSQL connection string (`postgresql://…`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `JWT_SECRET`                  | **yes**  | —                                                 | HS256 signing secret, ≥ 32 characters. In production it must not be the `.env.example` placeholder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `JWT_EXPIRES_IN_SECONDS`      | no       | `900`                                             | Access-token lifetime (60 – 86400).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `JWT_ISSUER`                  | no       | `digital-pantry-api`                              | `iss` claim (set and verified).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `JWT_AUDIENCE`                | no       | `digital-pantry-clients`                          | `aud` claim (set and verified).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `CORS_ORIGINS`                | no       | `http://localhost:3000`                           | Comma-separated allowed origins, or `*`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `LOG_LEVEL`                   | no       | `info`                                            | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `SWAGGER_ENABLED`             | no       | `true`                                            | Serve Swagger UI at `/docs` and OpenAPI JSON at `/docs-json`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `AUTH_RATE_LIMIT_TTL_SECONDS` | no       | `60`                                              | Rate-limit window for `POST /auth/register` and `POST /auth/login`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `AUTH_RATE_LIMIT_MAX`         | no       | `10`                                              | Max requests per client IP, per route, per window.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TRUST_PROXY`                 | no       | `false`                                           | Set `true` behind a reverse proxy so the client IP comes from `X-Forwarded-For`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `WEB_API_SECRET`              | no       | none                                              | Shared with the web app (32+ characters). Requests with it may say which visitor they're for, so rate limits count visitors instead of the web server. Set it in production.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `FDC_API_KEY`                 | no       | —                                                 | [api.data.gov key](https://fdc.nal.usda.gov/api-key-signup) for USDA FoodData Central. Imports a branded food's full nutrition the first time it's added by `fdcId`, and powers USDA search when the local copy isn't loaded. Foundation / SR Legacy foods in the local copy never need it. Without it: with the local copy loaded, search and barcodes still work and foods are imported from the copy **without nutrients**; without the copy, search returns `503 USDA_IMPORT_DISABLED` and only foods already in the database can be added. `DEMO_KEY` works for light testing. |
| `FDC_API_BASE_URL`            | no       | `https://api.nal.usda.gov/fdc/v1`                 | FoodData Central API base URL.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `FDC_TIMEOUT_MS`              | no       | `20000`                                           | Timeout for one FDC request (1000–60000). Uncached FDC lookups can take over 10 s.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GOOGLE_CLIENT_ID`            | no       | —                                                 | OAuth client id from Google Cloud Console (the web app's `GOOGLE_CLIENT_ID`). Enables Sign in with Google; without it those endpoints return `503 GOOGLE_SIGN_IN_DISABLED`. The API only verifies Google ID tokens, so it doesn't need the client secret.                                                                                                                                                                                                                                                                                                                           |
| `GOOGLE_JWKS_URL`             | no       | `https://www.googleapis.com/oauth2/v3/certs`      | Google's public signing keys. Only changed in tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `GOOGLE_ISSUERS`              | no       | `https://accounts.google.com,accounts.google.com` | Accepted `iss` values of Google ID tokens.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Docker Compose (`docker-compose.yml`) also reads `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` and `POSTGRES_PORT`. They default to `pantry` / `pantry` / `digital_pantry` / `5433`.

Templates: [`.env.example`](.env.example) (development) and [`.env.test.example`](.env.test.example) (e2e tests).

---

## 6. Installation

Prerequisites: **Node.js ≥ 24**, **pnpm 11** (`corepack enable`), and **Docker** for PostgreSQL.

```bash
# From the repository root: installs every workspace and generates the Prisma client
pnpm install

cd apps/api
cp .env.example .env
cp .env.test.example .env.test

# Replace JWT_SECRET in .env with a real random secret:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

> pnpm only runs install scripts for allow-listed packages. `pnpm-workspace.yaml` → `allowBuilds` allows `argon2`, `prisma`, `@prisma/engines` and `esbuild`.

---

## 7. Database setup

```bash
cd apps/api
pnpm db:up                # docker compose up -d --wait  (PostgreSQL 18 on localhost:5433)
pnpm db:migrate:deploy    # apply migrations to the dev database
pnpm db:seed              # load the sample food catalog
pnpm db:load-usda <zips>  # optional: local copy of USDA's foods (~2.5 min)
```

See [Loading the USDA data](#loading-the-usda-data) for where to get the zip.

On first start the container creates two databases:

| Database              | Used by                                                            |
| --------------------- | ------------------------------------------------------------------ |
| `digital_pantry`      | Development (`.env`)                                               |
| `digital_pantry_test` | E2E tests (`.env.test`). Migrated automatically by the test suite. |

Port **5433** is used so this doesn't clash with a Postgres server you may already run on 5432. To use another server, change `DATABASE_URL`.

`pnpm db:down` stops the container. The data stays in the `postgres-data` Docker volume.

---

## 8. Migration commands

Run these from `apps/api`.

| Command                      | What it does                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm db:migrate:deploy`     | Applies pending migrations (`prisma migrate deploy`). Use this in CI and production.             |
| `pnpm db:migrate --name <x>` | After editing `schema.prisma`: creates and applies a new migration (`prisma migrate dev`).       |
| `pnpm db:migrate:status`     | Shows which migrations are applied.                                                              |
| `pnpm admin:create`          | Creates an admin login, or changes one's password. Asks for both; the password isn't shown.      |
| `pnpm recipes:load <file>`   | Loads recipes from a Wikibooks download (see [Recipes](#recipes)).                               |
| `pnpm db:reset`              | **Destructive.** Drops the dev database and reapplies all migrations.                            |
| `pnpm db:generate`           | Regenerates the Prisma client (also runs on `pnpm install` and `pnpm build`).                    |
| `pnpm db:studio`             | Opens Prisma Studio.                                                                             |
| `pnpm docs:erd`              | Re-renders `docs/erd.jpeg` from `docs/erd.mmd` (needs Docker, plus macOS `sips` or ImageMagick). |

Migrations in [`prisma/migrations`](prisma/migrations):

1. `20261025095028_init`: every table, enum, primary key, unique constraint, foreign key and index.
2. `20261025095053_pantry_food_quantity_check`: adds `CHECK (quantity >= 0)` to `pantry_food`.
3. `20261025110327_food_source_type_and_user_defined_foods`: the ERD v2 `Food` changes. Adds the `food_source_type` enum, `source_type`, `created_by` and `created_at`, makes the optional columns nullable, backfills existing foods as `USDA_BRANDED`, and adds the source-type and serving-size CHECK constraints.
4. `20261025120000_serving_size_table`: ERD v3. Creates `serving_size` (PK/FK `food_id`, `amount > 0`, FK `unit_id`), copies existing serving sizes into it, and drops `food.serving_size`/`serving_size_unit` with their CHECKs.
5. `20261025130000_food_subtypes_no_nulls`: ERD v4. Creates `usda_food`, `user_food` and `food_brand`, copies `fdc_id`/`last_synced_at`/`created_by`/`brand_id` into them, drops those nullable `food` columns and their CHECKs, and adds the subtype triggers.
6. `20261114120000_categories_and_pantry_notes`: ERD v5. Creates `category` (with the USDA category list), `food_category` and `pantry_food_note` (CHECK `pantry_food_note_length`: 1–500 characters).
7. `20261114200000_fdc_products_and_receipt_matches`: ERD v6. Enables `pg_trgm`, creates the `fdc_product*` tables (empty; see [Loading the USDA data](#loading-the-usda-data)), `receipt_line_match`, their CHECKs, and the `fdc_product_search` materialized view with a trigram index.
8. `20261115090000_usda_generic_foods`: ERD v7. Adds the `usda_data_type` enum, `data_type` on `usda_food` (existing foods are `BRANDED`) and `fdc_product`, and the `fdc_nutrient` / `fdc_product_nutrient` tables with their CHECKs.
9. `20261115120000_food_barcodes`: ERD v8. Creates `food_barcode` (CHECK: 14 digits) and backfills it for already-imported USDA foods whose product is in the local copy.
10. `20261115150000_google_sign_in`: ERD v9. Creates `user_password`, copies every `user_auth.password_hash` into it, then drops that column; creates the `auth_provider` enum and `user_oauth_account`, with CHECKs.
11. `20261130120000_grocery_list`: ERD v10. Creates `grocery_item` (empty; foods removed before it aren't listed).
12. `20261130190000_sessions_and_rate_limits`: ERD v11. Creates `user_session` and `rate_limit_window` (both empty, so everyone logs in again after the deployment).
13. `20261130230000_admin`: ERD v12. Creates `admin` and `admin_session` (empty; add an admin with `pnpm admin:create`).
14. `20261201100000_user_activity`: ERD v13. Creates `user_active_day` (empty; earlier use wasn't recorded).
15. `20261201200000_recipes`: ERD v14. Creates the recipe tables and `grocery_ingredient` (empty; load recipes with `pnpm recipes:load`).

---

## 9. Seed commands

```bash
pnpm db:seed     # prisma db seed  ->  tsx prisma/seed.ts
```

The seed is **idempotent**: it upserts by fixed UUIDs, so you can run it repeatedly. It loads 5 units, 4 brands, 9 nutrients, the USDA category list, and 8 foods with their nutrient amounts and categories (e.g. Rolled Oats → `Cereal`, Whole Milk → `Milk`). Seeded foods are stored as `USDA_BRANDED`, but the data is sample data, **not** imported from USDA FoodData Central. The `fdc_id` values use a made-up `9000001+` range, and `last_synced_at` is set to the time the seed ran.

Seeded IDs you can use in the examples below:

| Record                | ID                                     |
| --------------------- | -------------------------------------- |
| Rolled Oats           | `00000000-0000-4000-8000-000000040001` |
| Whole Milk            | `00000000-0000-4000-8000-000000040002` |
| Sunrise Farms (brand) | `00000000-0000-4000-8000-000000020002` |
| Protein (nutrient)    | `00000000-0000-4000-8000-000000030002` |
| `g` (unit)            | `00000000-0000-4000-8000-000000010001` |
| `mg` (unit)           | `00000000-0000-4000-8000-000000010002` |

No users are seeded. Register one with `POST /auth/register`.

**Where the categories come from.** [`prisma/data/usda-branded-food-categories.json`](prisma/data/usda-branded-food-categories.json) holds the 186 USDA FoodData Central branded-food categories (`branded_food_category`) that at least 100 foods use. Together they cover 99.8% of the categorized foods in the October 2026 Branded Foods CSV. Raw FDC values are normalized first: dash and spacing variants are merged (`Chicken – Prepared/Processed` and `Chicken  Prepared/Processed` both become `Chicken - Prepared/Processed`), and values that aren't category names (long GS1 definitions pasted into the field) are dropped. The migration and the seed both load this list. A USDA import whose food has a rarer USDA category adds that category too.

To rebuild the list from a newer FDC release, download the Branded Foods CSV zip from [FoodData Central](https://fdc.nal.usda.gov/download-datasets) and run:

```bash
unzip -p FoodData_Central_branded_food_csv_<date>.zip '*/branded_food.csv' \
  | pnpm exec tsx scripts/build-usda-categories.ts FoodData_Central_branded_food_csv_<date> 100
```

The last argument is the minimum number of foods per category. New categories reach the database through `pnpm db:seed`.

### Loading the USDA data

`pnpm db:load-usda` fills the local copy used by search, barcode lookup and receipt matching. It's optional, and any of its datasets can be loaded on its own. The API uses what's loaded and the live USDA API (`FDC_API_KEY`) for the rest:

| Loaded                                  | Search (`GET /usda/foods`)                                   | Barcode lookup | Receipt and voice matching                                | Database size |
| --------------------------------------- | ------------------------------------------------------------ | -------------- | --------------------------------------------------------- | ------------- |
| All three                               | Local                                                        | Local          | Local generic foods and products, printed barcodes        | ~500 MB       |
| **Foundation + SR Legacy** (no Branded) | Up to 5 local generic foods first, then live branded results | Live           | Local generic foods; no printed-barcode matches           | ~55 MB        |
| Nothing                                 | Live                                                         | Live           | Only foods already in the database and remembered matches | —             |

The middle row is meant for small hosted databases, such as a 0.5 GB free tier: produce and other unbranded foods still match receipts and lead search results, and packaged products come from the USDA API. Receipt matching never calls the USDA API, so a long receipt can't use up its rate limit.

Download the CSV zips from [FoodData Central](https://fdc.nal.usda.gov/download-datasets) and pass one or more of them (or folders with their CSV files). The dataset is detected from the files, and each one replaces only its own rows, so you can reload them separately. `unzip` must be installed.

```bash
pnpm db:load-usda \
  ~/Downloads/FoodData_Central_branded_food_csv_2026-10-29.zip \
  ~/Downloads/FoodData_Central_foundation_food_csv_2026-04-30.zip \
  ~/Downloads/FoodData_Central_sr_legacy_food_csv_2018-04.zip
```

| Dataset              | What it is                                                                                            | Download | Loaded                                        | Time    |
| -------------------- | ----------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------- | ------- |
| **Branded Foods**    | Packaged products with barcodes                                                                       | ~450 MB  | 440,177 products (newest version per barcode) | 1–2 min |
| **Foundation Foods** | Newer lab data for basic foods ("Bananas, ripe and slightly ripe, raw")                               | ~4 MB    | 400 foods                                     | ~4 s    |
| **SR Legacy**        | USDA's final Standard Reference (2018): ~7,800 basic foods ("Bananas, raw", "Egg, whole, raw, fresh") | ~6 MB    | 7,793 foods                                   | ~18 s   |

Branded foods give packaged groceries and barcodes. Foundation and SR Legacy give **produce, meat, eggs and other unbranded foods** that receipts list as "BANANAS" or "YEL ONION". They're stored with every nutrient (per 100 g), so adding one needs no USDA API call.

> **Note:** USDA's October 2026 Foundation CSV release is missing `food.csv`, `food_nutrient.csv` and `food_portion.csv`. The loader refuses an incomplete download with a clear message; use the April 2026 release (`FoodData_Central_foundation_food_csv_2026-04-30.zip`).

Details of the branded load: the October 2026 release (2,010,212 rows) becomes 440,177 products: 440,169 with barcodes, 439,226 with brands, 439,683 with a category (the 186 branded categories, plus a few USDA food groups added by the generic datasets), and 440,006 with a serving size. The whole copy (all three datasets) takes about 350 MB. Each load runs in one transaction; searches wait until it commits. Reload when USDA publishes a new release, roughly twice a year (SR Legacy no longer changes).

Search speed on that copy: typical queries take 4–12 ms, very common words like "milk" (18,000 matches) about 100–250 ms, and the typo-tolerant fallback 40–300 ms.

---

## 10. Running the API

```bash
# from apps/api
pnpm dev            # watch mode (nest start --watch), pretty logs
pnpm build          # compile to dist/
pnpm start:prod     # node dist/main

# or from the repository root with Turborepo
pnpm dev                       # web (3000), docs (3001) and api (4000)
pnpm turbo run dev --filter=api
```

- API: <http://localhost:4000>
- Health: <http://localhost:4000/health>
- Swagger UI: <http://localhost:4000/docs>

---

## 11. Authentication

### Flow

1. `POST /auth/register`, `POST /auth/login` or [Sign in with Google](#sign-in-with-google) returns `accessToken`.
2. Send it on every protected request: `Authorization: Bearer <accessToken>`.
3. When it expires (default 15 minutes), log in again.

### Tokens

- JWT signed with **HS256** using `JWT_SECRET`. The claims are `sub` (user id), `sid` (session id), `iat`, `exp`, `iss` and `aud`. The server checks `iss`, `aud`, `exp`, the signature and the algorithm on every request.
- A **global guard** protects every route except those marked `@Public()`: `POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `POST /auth/google/link-with-password` and `GET /health`.
- **Sessions.** Every login creates a `user_session` row, and the guard checks on each request that the token's session still exists, so logging out (`POST /auth/logout`), logging out everywhere (`POST /auth/logout-all`) and deleting a user stop tokens immediately. A user's expired sessions are deleted at their next login. Tokens issued before sessions existed are rejected.
- **Activity.** Each user's first request of a day (UTC) is recorded in `user_active_day`, for the admin page's retention charts. Only the date is kept, and a failure to record it never fails the request.
- **No refresh tokens.** A session lasts as long as its token (`JWT_EXPIRES_IN_SECONDS`); then the user logs in again. To end every session of every user, rotate `JWT_SECRET`.
- Clients should keep tokens in memory or secure storage. The API never puts tokens in cookies or URLs, and they never appear in logs.

### Passwords

- Hashed with **argon2id** (memory 19 MiB, 2 iterations, parallelism 1: the OWASP baseline) and a random salt. Checked with `argon2.verify`.
- If the hashing parameters are raised later, older hashes are rehashed on the user's next successful login.
- Password rules: **12–128 characters**, with at least one uppercase letter, one lowercase letter, one number and one symbol.
- Login failures always return the same `401 Invalid email or password`. For unknown emails, and for accounts without a password (Google-only), a dummy hash is still checked, so response time doesn't reveal which emails are registered or how they sign in.
- **20 wrong passwords for one email** in 15 minutes, from any IPs, make that email wait (`429 TOO_MANY_FAILED_LOGINS`), even for the right password. It's the same for emails without an account, further attempts don't extend it, a successful login resets it, and Google sign-in isn't affected.
- Passwords live in `user_password` (1 : 0..1). Accounts created with Google have none until they add one with `POST /auth/password`.
- `password_hash` and secrets never appear in any response or log.

### Sign in with Google

The web app runs Google's OpenID Connect authorization code flow (with PKCE, `state` and a `nonce`) on its server, exchanges the code for Google's **ID token**, and sends that token to the API. The API verifies it itself: the RS256 signature against Google's published keys (cached per `Cache-Control`), the issuer, the audience (`GOOGLE_CLIENT_ID`), expiry, the nonce, and that Google has verified the email. Google accounts are identified by Google's user id (`sub`).

`POST /auth/google` then does one of three things:

| Situation                                                                                 | Result                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| This Google account is linked to a user                                                   | `SIGNED_IN` with an access token                                                                                                                                                 |
| No account has this email                                                                 | `ACCOUNT_CREATED`: a user with the Google name and email, **no password**, and the Google link; signed in                                                                        |
| An account has this email, but Google isn't linked                                        | `LINK_REQUIRED` with a `linkToken`. Nothing is linked yet: the user confirms the account's password with `POST /auth/google/link-with-password`, which links Google and signs in |
| An account **created with Google** has this email, but this is a different Google account | `409 GOOGLE_ACCOUNT_MISMATCH`. That account has no password to confirm, so it isn't sent to the password step                                                                    |

**Accounts created with Google never need a password**: they sign in with Google only. They can optionally add one (`POST /auth/password`), and Google can't be disconnected from them unless they do, so they can't lock themselves out. Signed-in users can also link Google from their account (`POST /auth/google/link`, same email required), disconnect it (`DELETE /auth/google`, only if the account has a password), and add a password to a Google-only account (`POST /auth/password`). `GET /auth/sign-in-methods` reports what's set. See ERD assumptions 30–31 for why accounts are never linked by email alone.

The `linkToken` is a JWT signed with `JWT_SECRET` like access tokens, but with its own audience (`<JWT_AUDIENCE>:google-link`), a 10-minute lifetime, and only the Google user id and email, so it can't be used as an access token (and vice versa).

### Email

Emails are trimmed, Unicode NFKC-normalized and lowercased before storage and lookup, so `" Ada@Example.COM "` and `ada@example.com` are the same account. The `user_auth.email` unique index blocks duplicates; a duplicate registration returns `409`.

### Admins

The admin page's endpoints (`/admin/*`) need an **admin's** token. Admins have their own table (`admin`), sessions and token audience, so users' tokens don't work there and admins' don't work anywhere else. They're created with `pnpm admin:create`, never through the API, and aren't in the Swagger docs. Logins last an hour and have the same rate limits as users'.

| Endpoint                           | What it does                                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /admin/login`                | `{ email, password }` → `{ accessToken, expiresIn, email }`                                                                               |
| `POST /admin/logout`               | `204`: ends the admin's session                                                                                                           |
| `GET /admin/stats`                 | Totals: users, new users (7 days), logged-in users, pantries, custom foods                                                                |
| `GET /admin/retention`             | `period=week` (default) or `day`: active users per period, the share back in each period after joining, and the same by when users joined |
| `GET /admin/users`                 | Users, newest first. `search` (name or email), `page`, `pageSize`                                                                         |
| `POST /admin/users/:userId/logout` | `204`: ends the user's sessions                                                                                                           |
| `DELETE /admin/users/:userId`      | `204`: deletes the account, the pantries it owns and its foods. `409 USER_FOODS_IN_USE` while its foods are in other people's pantries    |

Logging out and deleting users is written to the log with the admin's id.

### Rate limiting

`POST /auth/register`, `POST /auth/login`, `POST /auth/google` and `POST /auth/google/link-with-password` allow `AUTH_RATE_LIMIT_MAX` requests (default 10) per client IP, per route, every `AUTH_RATE_LIMIT_TTL_SECONDS` (default 60 s). Going over returns `429` with a `Retry-After` header. Counts are kept in the database (`rate_limit_window`), so every instance shares them, under keyed hashes rather than IPs or emails. IPv6 clients count by their /64. Responses also include `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`. `GET /usda/foods` and `GET /usda/foods/barcode/:code` share a limit of 30 requests per minute per client IP, and `POST /receipts/match` allows 20 per minute.

**Client IP.** The web server calls this API for its visitors, so it sends their IP in `X-Client-IP`, with `X-Web-Api-Secret` to prove who it is (`WEB_API_SECRET`, the same in both apps). Without the right secret the header is ignored, and the caller's own IP counts (from `X-Forwarded-For` with `TRUST_PROXY=true`).

### Authorization rules

| Action                                       |                                    Owner                                     | Member | Anyone else |
| -------------------------------------------- | :--------------------------------------------------------------------------: | :----: | :---------: |
| View pantry, members, pantry foods           |                                      ✅                                      |   ✅   |     404     |
| Add / update / consume / remove pantry foods |                                      ✅                                      |   ✅   |     404     |
| View and change the grocery list             |                                      ✅                                      |   ✅   |     404     |
| See, rate and report published recipes       |                                      ✅                                      |   ✅   |  Any user   |
| Rename or delete pantry                      |                                      ✅                                      |  403   |     404     |
| Invite, list sent invites, revoke invites    |                                      ✅                                      |  403   |     404     |
| Remove another member                        |                                      ✅                                      |  403   |     404     |
| Leave the pantry (remove yourself)           |                           409 (owner can't leave)                            |   ✅   |     404     |
| Accept / decline an invite                   |                Only the invited user. Everyone else gets 404.                |        |             |
| Read or update a profile                     | Only your own (`/users/me`). There is no way to read another user's profile. |        |             |

Foods have their own rules: USDA foods are read-only, and user-defined foods are visible to their creator and to members of pantries that contain them, but only the creator can change them. See [Foods](#foods).

These checks live in `PantryAccessService` (pantries) and `visibleFoodWhere` (foods) in the service layer, so changing a pantry ID in the URL can't get around them. **401** means the token is missing or invalid. **403** means you can see the pantry but your role isn't allowed to do this. **404** means you have no access, and it looks the same as "doesn't exist".

---

## 12. Complete API request reference

### Conventions

**Base URL:** `http://localhost:4000` (no global prefix).

**Shell variables** used in the curl examples:

```bash
export API=http://localhost:4000
export TOKEN=<accessToken from register/login>
export PANTRY_ID=7c696fdd-2638-4084-a8eb-0bf482594ab3
export USER_ID=cf70c6de-72c3-40fc-9368-e837524a3908     # another user (e.g. an invitee)
export FOOD_ID=00000000-0000-4000-8000-000000040002     # seeded "Whole Milk"
```

**Request headers**

| Header                           | When                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `Authorization: Bearer <token>`  | Every endpoint except register, login and health                                                                     |
| `Content-Type: application/json` | Every request with a body (POST/PATCH)                                                                               |
| `X-Request-Id` (optional)        | Your own correlation id (1–128 chars of `A-Z a-z 0-9 . _ -`). It is echoed back; otherwise the server generates one. |

**Success format**

```json
{ "success": true, "data": { "...": "..." } }
```

Lists add `meta`:

```json
{ "success": true, "data": [ ... ], "meta": { "page": 1, "pageSize": 20, "totalItems": 42, "totalPages": 3 } }
```

`DELETE` endpoints return **`204 No Content`** with no body.

**Pagination query parameters** (all list endpoints)

| Param      | Type    | Default | Rules   |
| ---------- | ------- | ------- | ------- |
| `page`     | integer | `1`     | ≥ 1     |
| `pageSize` | integer | `20`    | 1 – 100 |

Many list endpoints also take `sortOrder` (`asc` default, or `desc`), `sortBy` and `search` (case-insensitive substring match). Unknown query parameters are rejected with `400`.

**Decimals.** `quantity` and `amount` inputs can be a JSON number (`2.5`) or a string (`"2.5"`). They must be non-negative, with at most 9 integer digits and 3 decimal places. Exponents (`1e3`) aren't allowed. Outputs are always strings padded to the column's scale (`"2.500"`).

**UUIDs.** Every `:id` path parameter must be a UUID. Anything else returns `400 VALIDATION_ERROR`.

**Common errors** apply to every protected endpoint even when a table below doesn't list them. They are `401 UNAUTHORIZED` (missing, invalid or expired token), `400 VALIDATION_ERROR` (bad body, query or path parameter) and `500 INTERNAL_SERVER_ERROR`. The error format is described under [Error handling](#13-error-handling).

### Endpoint index

| Method        | URL                                                                                     | Auth   | Who                                      |
| ------------- | --------------------------------------------------------------------------------------- | ------ | ---------------------------------------- |
| GET           | [`/health`](#get-health)                                                                | Public | Anyone                                   |
| POST          | [`/auth/register`](#post-authregister)                                                  | Public | Anyone (rate limited)                    |
| POST          | [`/auth/login`](#post-authlogin)                                                        | Public | Anyone (rate limited)                    |
| POST          | [`/auth/logout`](#post-authlogout-and-post-authlogout-all)                              | Bearer | Any user (this session)                  |
| POST          | [`/auth/logout-all`](#post-authlogout-and-post-authlogout-all)                          | Bearer | Any user (all own sessions)              |
| GET           | [`/auth/me`](#get-authme)                                                               | Bearer | Any user                                 |
| POST          | [`/auth/google`](#post-authgoogle)                                                      | Public | Anyone (rate limited)                    |
| POST          | [`/auth/google/link-with-password`](#post-authgooglelink-with-password)                 | Public | Anyone (rate limited)                    |
| POST          | [`/auth/google/link`](#post-authgooglelink)                                             | Bearer | Any user (own account)                   |
| DELETE        | [`/auth/google`](#delete-authgoogle)                                                    | Bearer | Any user (own account)                   |
| GET           | [`/auth/sign-in-methods`](#get-authsign-in-methods)                                     | Bearer | Any user (own account)                   |
| POST          | [`/auth/password`](#post-authpassword)                                                  | Bearer | Any user without a password              |
| GET           | [`/users/me`](#get-usersme)                                                             | Bearer | Any user (own profile)                   |
| PATCH         | [`/users/me`](#patch-usersme)                                                           | Bearer | Any user (own profile)                   |
| POST          | [`/pantries`](#post-pantries)                                                           | Bearer | Any user                                 |
| GET           | [`/pantries`](#get-pantries)                                                            | Bearer | Any user (own pantries)                  |
| GET           | [`/pantries/:pantryId`](#get-pantriespantryid)                                          | Bearer | Owner, member                            |
| PATCH         | [`/pantries/:pantryId`](#patch-pantriespantryid)                                        | Bearer | Owner                                    |
| DELETE        | [`/pantries/:pantryId`](#delete-pantriespantryid)                                       | Bearer | Owner                                    |
| GET           | [`/pantries/:pantryId/members`](#get-pantriespantryidmembers)                           | Bearer | Owner, member                            |
| DELETE        | [`/pantries/:pantryId/members/:userId`](#delete-pantriespantryidmembersuserid)          | Bearer | Owner (anyone), member (self)            |
| POST          | [`/pantries/:pantryId/invites`](#post-pantriespantryidinvites)                          | Bearer | Owner                                    |
| GET           | [`/pantries/:pantryId/invites`](#get-pantriespantryidinvites)                           | Bearer | Owner                                    |
| DELETE        | [`/pantries/:pantryId/invites/:userId`](#delete-pantriespantryidinvitesuserid)          | Bearer | Owner                                    |
| GET           | [`/invites`](#get-invites)                                                              | Bearer | Any user (own invites)                   |
| PATCH         | [`/invites/:pantryId/:userId`](#patch-invitespantryiduserid)                            | Bearer | Invited user                             |
| GET           | [`/pantries/:pantryId/foods`](#get-pantriespantryidfoods)                               | Bearer | Owner, member                            |
| POST          | [`/pantries/:pantryId/foods`](#post-pantriespantryidfoods)                              | Bearer | Owner, member                            |
| GET           | [`/pantries/:pantryId/foods/:foodId`](#get-pantriespantryidfoodsfoodid)                 | Bearer | Owner, member                            |
| PATCH         | [`/pantries/:pantryId/foods/:foodId`](#patch-pantriespantryidfoodsfoodid)               | Bearer | Owner, member                            |
| DELETE        | [`/pantries/:pantryId/foods/:foodId`](#delete-pantriespantryidfoodsfoodid)              | Bearer | Owner, member                            |
| POST          | [`/pantries/:pantryId/foods/:foodId/consume`](#post-pantriespantryidfoodsfoodidconsume) | Bearer | Owner, member                            |
| GET           | [`/grocery-items`](#grocery-list)                                                       | Bearer | Any user (own pantries' lists)           |
| PATCH         | [`/pantries/:pantryId/grocery-items/:foodId`](#grocery-list)                            | Bearer | Owner, member                            |
| DELETE        | [`/pantries/:pantryId/grocery-items/:foodId`](#grocery-list)                            | Bearer | Owner, member                            |
| DELETE        | [`/pantries/:pantryId/grocery-items`](#grocery-list)                                    | Bearer | Owner, member                            |
| GET           | [`/grocery-ingredients`](#recipes)                                                      | Bearer | Any user (own pantries' lists)           |
| PATCH, DELETE | [`/pantries/:pantryId/grocery-ingredients/:ingredientId`](#recipes)                     | Bearer | Owner, member                            |
| GET           | [`/recipes`](#recipes), [`/recipes/:recipeId`](#recipes)                                | Bearer | Any user                                 |
| GET           | [`/pantries/:pantryId/recipes/recommended`](#recipes)                                   | Bearer | Owner, member                            |
| POST, DELETE  | [`/recipes/:recipeId/rating`](#recipes)                                                 | Bearer | Any user (own rating)                    |
| POST          | [`/recipes/:recipeId/reports`](#recipes)                                                | Bearer | Any user (rate limited)                  |
| POST          | [`/pantries/:pantryId/recipes/:recipeId/groceries`](#recipes)                           | Bearer | Owner, member                            |
| POST          | [`/foods`](#post-foods)                                                                 | Bearer | Any user (creates a user-defined food)   |
| GET           | [`/foods`](#get-foods)                                                                  | Bearer | Any user (visible foods)                 |
| GET           | [`/foods/:foodId`](#get-foodsfoodid)                                                    | Bearer | Any user (visible foods)                 |
| PATCH         | [`/foods/:foodId`](#patch-foodsfoodid)                                                  | Bearer | Creator of a user-defined food           |
| DELETE        | [`/foods/:foodId`](#delete-foodsfoodid)                                                 | Bearer | Creator of a user-defined food           |
| GET           | [`/brands`](#get-brands)                                                                | Bearer | Any user                                 |
| GET           | [`/brands/:brandId`](#get-brandsbrandid)                                                | Bearer | Any user                                 |
| GET           | [`/nutrients`](#get-nutrients)                                                          | Bearer | Any user                                 |
| GET           | [`/nutrients/:nutrientId`](#get-nutrientsnutrientid)                                    | Bearer | Any user                                 |
| GET           | [`/units`](#get-units)                                                                  | Bearer | Any user                                 |
| GET           | [`/units/:unitId`](#get-unitsunitid)                                                    | Bearer | Any user                                 |
| GET           | [`/categories`](#get-categories)                                                        | Bearer | Any user                                 |
| GET           | [`/categories/:categoryId`](#get-categoriescategoryid)                                  | Bearer | Any user                                 |
| GET           | [`/usda/foods`](#get-usdafoods)                                                         | Bearer | Any user (rate limited)                  |
| GET           | [`/usda/foods/barcode/:code`](#get-usdafoodsbarcodecode)                                | Bearer | Any user (rate limited)                  |
| POST          | [`/receipts/match`](#post-receiptsmatch)                                                | Bearer | Any user (rate limited)                  |
| POST          | [`/pantries/:pantryId/foods/bulk`](#post-pantriespantryidfoodsbulk)                     | Bearer | Owner, member                            |
| GET           | [`/pantries/:pantryId/foods/barcode/:code`](#get-pantriespantryidfoodsbarcodecode)      | Bearer | Owner, member                            |
| GET           | `/docs`, `/docs-json`                                                                   | Public | See [Swagger](#15-swagger-documentation) |

> `POST /pantries/:pantryId/members` is **intentionally not implemented**. Members join only by accepting an invite (ERD assumption 13).

---

### Health

#### `GET /health`

Checks that the process is up and the database answers (`SELECT 1`).

- **Authentication:** none (public). **Authorization:** none.
- **Path params:** none. **Query params:** none. **Headers:** optional `X-Request-Id`. **Body:** none.

```bash
curl $API/health
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "database": "up",
    "uptimeSeconds": 0.6,
    "timestamp": "2026-10-25T10:12:45.152Z"
  }
}
```

| Status | Code                   | When                          |
| ------ | ---------------------- | ----------------------------- |
| 503    | `DATABASE_UNAVAILABLE` | The database can't be reached |

---

### Authentication

#### `POST /auth/register`

Creates the `User` and `UserAuth` rows with the same UUID in one transaction, then returns an access token.

- **Authentication:** none (public), rate limited. **Authorization:** none.
- **Path params:** none. **Query params:** none.
- **Headers:** `Content-Type: application/json`.

**Body**

| Field       | Type   | Required | Rules                                                                      |
| ----------- | ------ | -------- | -------------------------------------------------------------------------- |
| `email`     | string | yes      | Valid email, ≤ 254 chars. Trimmed and lowercased. Must be unique.          |
| `password`  | string | yes      | 12–128 chars, with ≥ 1 uppercase, ≥ 1 lowercase, ≥ 1 number and ≥ 1 symbol |
| `firstName` | string | yes      | 1–100 chars after trimming                                                 |
| `lastName`  | string | yes      | 1–100 chars after trimming                                                 |

**Example request**

```json
{
  "email": "grace@example.com",
  "password": "Correct-Horse-42",
  "firstName": "Grace",
  "lastName": "Hopper"
}
```

```bash
curl -X POST $API/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"grace@example.com","password":"Correct-Horse-42","firstName":"Grace","lastName":"Hopper"}'
```

**201 Created**

```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJlZTUy...",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "user": {
      "userId": "ee5213cf-4809-4159-932f-a319db04e1f6",
      "email": "grace@example.com",
      "firstName": "Grace",
      "lastName": "Hopper",
      "createdAt": "2026-10-25T10:12:45.226Z"
    }
  }
}
```

| Status | Code                | When                                                                       |
| ------ | ------------------- | -------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`  | Invalid email, weak password, blank names, or unknown fields (e.g. `role`) |
| 409    | `CONFLICT`          | `An account with this email already exists`                                |
| 429    | `TOO_MANY_REQUESTS` | Rate limit exceeded                                                        |

#### `POST /auth/login`

- **Authentication:** none (public), rate limited. **Authorization:** none.
- **Path params:** none. **Query params:** none. **Headers:** `Content-Type: application/json`.

**Body**

| Field      | Type   | Required | Rules                          |
| ---------- | ------ | -------- | ------------------------------ |
| `email`    | string | yes      | Valid email (case-insensitive) |
| `password` | string | yes      | Non-empty, ≤ 128 chars         |

```bash
curl -X POST $API/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"grace@example.com","password":"Correct-Horse-42"}'
```

**200 OK:** same body as register (`accessToken`, `tokenType`, `expiresIn`, `user`).

| Status | Code                | When                                                    |
| ------ | ------------------- | ------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`  | Missing or malformed fields                             |
| 401    | `UNAUTHORIZED`      | `Invalid email or password` (same for an unknown email) |
| 429    | `TOO_MANY_REQUESTS` | Rate limit exceeded                                     |

#### `POST /auth/logout` and `POST /auth/logout-all`

`logout` ends the session of the token it's called with; `logout-all` ends every session of the user, including that one. Their tokens stop working at once. No body.

**204 No Content**

| Status | Code           | When                                            |
| ------ | -------------- | ----------------------------------------------- |
| 401    | `UNAUTHORIZED` | Missing/invalid token, or its session has ended |

#### `GET /auth/me`

Returns the user the token belongs to.

- **Authentication:** Bearer token. **Authorization:** any authenticated user.
- **Path params:** none. **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/auth/me -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "userId": "ee5213cf-4809-4159-932f-a319db04e1f6",
    "email": "grace@example.com",
    "firstName": "Grace",
    "lastName": "Hopper",
    "createdAt": "2026-10-25T10:12:45.226Z"
  }
}
```

| Status | Code           | When                                                         |
| ------ | -------------- | ------------------------------------------------------------ |
| 401    | `UNAUTHORIZED` | `Missing bearer token`, or `Invalid or expired access token` |

#### `POST /auth/google`

Signs in with a Google ID token, creates an account, or asks to link one. See [Sign in with Google](#sign-in-with-google).

- **Authentication:** none (rate limited like login). **Body:** `{ "idToken": string, "nonce"?: string }`. `nonce` is the value sent in the authorization request; the token must contain it.

**200 OK**

```json
{
  "success": true,
  "data": {
    "status": "ACCOUNT_CREATED",
    "email": "grace@gmail.com",
    "auth": {
      "accessToken": "eyJ...",
      "tokenType": "Bearer",
      "expiresIn": 900,
      "user": {
        "userId": "...",
        "email": "grace@gmail.com",
        "firstName": "Grace",
        "lastName": "Hopper",
        "createdAt": "..."
      }
    },
    "linkToken": null
  }
}
```

`status` is `SIGNED_IN`, `ACCOUNT_CREATED` or `LINK_REQUIRED`. For `LINK_REQUIRED`, `auth` is `null` and `linkToken` is set.

| Status | Code                        | When                                                            |
| ------ | --------------------------- | --------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`          | Missing or oversized `idToken`                                  |
| 401    | `INVALID_GOOGLE_TOKEN`      | Forged, expired, wrong-app, wrong-nonce or malformed token      |
| 401    | `GOOGLE_EMAIL_NOT_VERIFIED` | Google hasn't verified the account's email                      |
| 409    | `GOOGLE_ACCOUNT_MISMATCH`   | The email's account was created with a different Google account |
| 429    | `TOO_MANY_REQUESTS`         | Rate limit exceeded                                             |
| 502    | `GOOGLE_UNAVAILABLE`        | Google's signing keys couldn't be fetched                       |
| 503    | `GOOGLE_SIGN_IN_DISABLED`   | `GOOGLE_CLIENT_ID` isn't set                                    |

#### `POST /auth/google/link-with-password`

After `LINK_REQUIRED`: confirms the existing account's password, links the Google account, and signs in.

- **Authentication:** none (rate limited). **Body:** `{ "linkToken": string, "password": string }`.

**200 OK:** the same `AuthResponse` as `POST /auth/login`.

| Status | Code                    | When                                                                  |
| ------ | ----------------------- | --------------------------------------------------------------------- |
| 401    | `UNAUTHORIZED`          | `Invalid email or password`                                           |
| 401    | `INVALID_LINK_TOKEN`    | The link token expired (10 minutes), is forged, or is an access token |
| 409    | `GOOGLE_ALREADY_LINKED` | A different Google account is already linked                          |
| 409    | `GOOGLE_ACCOUNT_IN_USE` | This Google account was linked to another user meanwhile              |

#### `POST /auth/google/link`

Links a Google account to the signed-in user. Idempotent for the same Google account.

- **Authentication:** Bearer. **Body:** `{ "idToken": string, "nonce"?: string }`.

**200 OK:** the [sign-in methods](#get-authsign-in-methods).

| Status | Code                                                | When                                                 |
| ------ | --------------------------------------------------- | ---------------------------------------------------- |
| 401    | `INVALID_GOOGLE_TOKEN`, `GOOGLE_EMAIL_NOT_VERIFIED` | As for `POST /auth/google`                           |
| 409    | `GOOGLE_EMAIL_MISMATCH`                             | The Google account's email isn't the account's email |
| 409    | `GOOGLE_ACCOUNT_IN_USE`                             | This Google account is linked to another user        |
| 409    | `GOOGLE_ALREADY_LINKED`                             | A different Google account is already linked         |

#### `DELETE /auth/google`

Disconnects the linked Google account.

- **Authentication:** Bearer. **200 OK:** the sign-in methods.

| Status | Code                  | When                                                      |
| ------ | --------------------- | --------------------------------------------------------- |
| 404    | `NOT_FOUND`           | No Google account is linked                               |
| 409    | `GOOGLE_ONLY_SIGN_IN` | The account has no password, so Google is its only way in |

#### `GET /auth/sign-in-methods`

- **Authentication:** Bearer.

```json
{
  "success": true,
  "data": {
    "email": "ada@example.com",
    "password": true,
    "google": { "linked": true, "linkedAt": "2026-11-15T09:30:00.000Z" },
    "googleAvailable": true
  }
}
```

`googleAvailable` is whether `GOOGLE_CLIENT_ID` is set on the API.

#### `POST /auth/password`

Adds a password to an account that has none (one created with Google). Changing an existing password isn't supported yet.

- **Authentication:** Bearer. **Body:** `{ "password": string }`, with the same rules as registration.
- **200 OK:** the sign-in methods. **400** `VALIDATION_ERROR` for a weak password. **409** `PASSWORD_ALREADY_SET`.

---

### User profile

#### `GET /users/me`

- **Authentication:** Bearer. **Authorization:** your own profile only. There is no endpoint for reading other users.
- **Path params:** none. **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/users/me -H "Authorization: Bearer $TOKEN"
```

**200 OK:** same shape as `GET /auth/me`.

| Status | Code           | When                  |
| ------ | -------------- | --------------------- |
| 401    | `UNAUTHORIZED` | Missing/invalid token |

#### `PATCH /users/me`

Updates first and/or last name. Email and password can't be changed here.

- **Authentication:** Bearer. **Authorization:** your own profile only.
- **Path params:** none. **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body** (at least one field)

| Field       | Type   | Required | Rules                      |
| ----------- | ------ | -------- | -------------------------- |
| `firstName` | string | no       | 1–100 chars after trimming |
| `lastName`  | string | no       | 1–100 chars after trimming |

```bash
curl -X PATCH $API/users/me \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"lastName":"Murray Hopper"}'
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "userId": "ee5213cf-4809-4159-932f-a319db04e1f6",
    "email": "grace@example.com",
    "firstName": "Grace",
    "lastName": "Murray Hopper",
    "createdAt": "2026-10-25T10:12:45.226Z"
  }
}
```

| Status | Code               | When                                                      |
| ------ | ------------------ | --------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Empty body, blank name, or any other field (e.g. `email`) |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                     |

---

### Pantries

**Pantry object**

| Field         | Type   | Description                        |
| ------------- | ------ | ---------------------------------- |
| `pantryId`    | uuid   |                                    |
| `pantryName`  | string |                                    |
| `ownerId`     | uuid   | `Pantry.owner_id`                  |
| `role`        | enum   | Caller's role: `OWNER` or `MEMBER` |
| `memberCount` | number | Members including the owner        |
| `foodCount`   | number | Distinct foods in the pantry       |

#### `POST /pantries`

Creates a pantry owned by the caller and adds the caller as a member, in one transaction.

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** none. **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body**

| Field        | Type   | Required | Rules                      |
| ------------ | ------ | -------- | -------------------------- |
| `pantryName` | string | yes      | 1–100 chars after trimming |

```bash
curl -X POST $API/pantries \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"pantryName":"Home Kitchen"}'
```

**201 Created**

```json
{
  "success": true,
  "data": {
    "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
    "pantryName": "Home Kitchen",
    "ownerId": "ee5213cf-4809-4159-932f-a319db04e1f6",
    "role": "OWNER",
    "memberCount": 1,
    "foodCount": 0
  }
}
```

| Status | Code               | When                                                                   |
| ------ | ------------------ | ---------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Missing or blank name, > 100 chars, or unknown fields (e.g. `ownerId`) |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                  |

#### `GET /pantries`

Lists pantries the caller owns or belongs to.

- **Authentication:** Bearer. **Authorization:** returns only the caller's pantries.
- **Path params:** none. **Headers:** `Authorization`. **Body:** none.

**Query params**

| Param       | Type    | Default      | Description                                  |
| ----------- | ------- | ------------ | -------------------------------------------- |
| `page`      | integer | `1`          |                                              |
| `pageSize`  | integer | `20`         | max 100                                      |
| `search`    | string  | —            | Substring of `pantryName`, case-insensitive  |
| `role`      | enum    | —            | `OWNER` or `MEMBER`: filter by caller's role |
| `sortBy`    | enum    | `pantryName` | `pantryName`                                 |
| `sortOrder` | enum    | `asc`        | `asc` or `desc`                              |

```bash
curl "$API/pantries?page=1&pageSize=20&search=kitchen" -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    {
      "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
      "pantryName": "Home Kitchen",
      "ownerId": "ee5213cf-4809-4159-932f-a319db04e1f6",
      "role": "OWNER",
      "memberCount": 1,
      "foodCount": 0
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 1, "totalPages": 1 }
}
```

| Status | Code               | When                                                   |
| ------ | ------------------ | ------------------------------------------------------ |
| 400    | `VALIDATION_ERROR` | `page=0`, `pageSize=101`, `role=ADMIN`, unknown params |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                  |

#### `GET /pantries/:pantryId`

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/pantries/$PANTRY_ID -H "Authorization: Bearer $TOKEN"
```

**200 OK:** `{ "success": true, "data": <Pantry object> }` (see `POST /pantries`).

| Status | Code               | When                                                       |
| ------ | ------------------ | ---------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | `pantryId must be a valid UUID`                            |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                      |
| 404    | `NOT_FOUND`        | `Pantry not found`: doesn't exist, or caller has no access |

#### `PATCH /pantries/:pantryId`

Renames a pantry.

- **Authentication:** Bearer. **Authorization:** **owner only**.
- **Path params:** `pantryId` (uuid). **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body**

| Field        | Type   | Required | Rules                      |
| ------------ | ------ | -------- | -------------------------- |
| `pantryName` | string | yes      | 1–100 chars after trimming |

```bash
curl -X PATCH $API/pantries/$PANTRY_ID \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"pantryName":"Shared Kitchen"}'
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
    "pantryName": "Shared Kitchen",
    "ownerId": "ee5213cf-4809-4159-932f-a319db04e1f6",
    "role": "OWNER",
    "memberCount": 1,
    "foodCount": 0
  }
}
```

| Status | Code               | When                                                     |
| ------ | ------------------ | -------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID or name                                     |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                    |
| 403    | `FORBIDDEN`        | `Only the pantry owner can perform this action` (member) |
| 404    | `NOT_FOUND`        | Not the owner or a member                                |

#### `DELETE /pantries/:pantryId`

Deletes the pantry along with its members, invites and pantry foods. Catalog foods aren't affected.

- **Authentication:** Bearer. **Authorization:** **owner only**.
- **Path params:** `pantryId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl -X DELETE $API/pantries/$PANTRY_ID -H "Authorization: Bearer $TOKEN"
```

**204 No Content** (empty body)

| Status | Code               | When                              |
| ------ | ------------------ | --------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID                      |
| 401    | `UNAUTHORIZED`     | Missing/invalid token             |
| 403    | `FORBIDDEN`        | Caller is a member, not the owner |
| 404    | `NOT_FOUND`        | No access                         |

---

### Pantry members

#### `GET /pantries/:pantryId/members`

Lists members, including the owner, sorted by first then last name. Emails aren't included.

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid). **Headers:** `Authorization`. **Body:** none.
- **Query params:** `page`, `pageSize`.

```bash
curl $API/pantries/$PANTRY_ID/members -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    {
      "userId": "cf70c6de-72c3-40fc-9368-e837524a3908",
      "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
      "firstName": "Alan",
      "lastName": "Turing",
      "role": "MEMBER"
    },
    {
      "userId": "ee5213cf-4809-4159-932f-a319db04e1f6",
      "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
      "firstName": "Grace",
      "lastName": "Murray Hopper",
      "role": "OWNER"
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 2, "totalPages": 1 }
}
```

| Status | Code               | When                       |
| ------ | ------------------ | -------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID or pagination |
| 401    | `UNAUTHORIZED`     | Missing/invalid token      |
| 404    | `NOT_FOUND`        | No access                  |

#### `DELETE /pantries/:pantryId/members/:userId`

The owner can remove any member. A member can only remove themselves, which means leaving the pantry. The owner can't be removed.

- **Authentication:** Bearer. **Authorization:** owner (any member) or member (self only).
- **Path params:** `pantryId` (uuid), `userId` (uuid: the member to remove). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl -X DELETE $API/pantries/$PANTRY_ID/members/$USER_ID -H "Authorization: Bearer $TOKEN"
```

**204 No Content**

| Status | Code               | When                                                             |
| ------ | ------------------ | ---------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID                                                     |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                            |
| 403    | `FORBIDDEN`        | `Only the pantry owner can remove other members`                 |
| 404    | `NOT_FOUND`        | Caller has no access (`Pantry not found`), or `Member not found` |
| 409    | `CONFLICT`         | `The pantry owner cannot be removed; delete the pantry instead`  |

---

### Pantry invitations

**Invite object**

| Field        | Type   | Description                                                   |
| ------------ | ------ | ------------------------------------------------------------- |
| `pantryId`   | uuid   |                                                               |
| `pantryName` | string |                                                               |
| `userId`     | uuid   | Invited user (`PantryInvite.user_id`)                         |
| `status`     | enum   | `PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED`                  |
| `invitee`    | object | `{ userId, firstName, lastName }`                             |
| `invitedBy`  | object | `{ userId, firstName, lastName }` (`PantryInvite.invited_by`) |

**Lifecycle:** `PENDING` → `ACCEPTED` (invitee accepts, which adds them as a member), `DECLINED` (invitee declines) or `REVOKED` (owner revokes). Re-inviting someone whose invite isn't pending resets the same row to `PENDING`.

#### `POST /pantries/:pantryId/invites`

Invites a registered user by email.

- **Authentication:** Bearer. **Authorization:** **owner only**.
- **Path params:** `pantryId` (uuid). **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body**

| Field   | Type   | Required | Rules                                        |
| ------- | ------ | -------- | -------------------------------------------- |
| `email` | string | yes      | Email of an existing user (case-insensitive) |

```bash
curl -X POST $API/pantries/$PANTRY_ID/invites \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"email":"alan@example.com"}'
```

**201 Created**

```json
{
  "success": true,
  "data": {
    "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
    "pantryName": "Shared Kitchen",
    "userId": "cf70c6de-72c3-40fc-9368-e837524a3908",
    "status": "PENDING",
    "invitee": {
      "userId": "cf70c6de-72c3-40fc-9368-e837524a3908",
      "firstName": "Alan",
      "lastName": "Turing"
    },
    "invitedBy": {
      "userId": "ee5213cf-4809-4159-932f-a319db04e1f6",
      "firstName": "Grace",
      "lastName": "Murray Hopper"
    }
  }
}
```

| Status | Code               | When                                                                                            |
| ------ | ------------------ | ----------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid email or UUID                                                                           |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                                           |
| 403    | `FORBIDDEN`        | Caller is a member, not the owner                                                               |
| 404    | `NOT_FOUND`        | No access to pantry, or `No user with that email was found`                                     |
| 409    | `CONFLICT`         | `User is already a member of this pantry` or `User already has a pending invite to this pantry` |

#### `GET /pantries/:pantryId/invites`

Lists invites sent for the pantry.

- **Authentication:** Bearer. **Authorization:** **owner only**.
- **Path params:** `pantryId` (uuid). **Headers:** `Authorization`. **Body:** none.

**Query params**

| Param      | Type    | Default | Description                                  |
| ---------- | ------- | ------- | -------------------------------------------- |
| `status`   | enum    | —       | `PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED` |
| `page`     | integer | `1`     |                                              |
| `pageSize` | integer | `20`    | max 100                                      |

```bash
curl "$API/pantries/$PANTRY_ID/invites?status=PENDING" -H "Authorization: Bearer $TOKEN"
```

**200 OK:** `{ "success": true, "data": [<Invite object>, ...], "meta": { "page": 1, "pageSize": 20, "totalItems": 1, "totalPages": 1 } }`

| Status | Code               | When                       |
| ------ | ------------------ | -------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID/status/paging |
| 401    | `UNAUTHORIZED`     | Missing/invalid token      |
| 403    | `FORBIDDEN`        | Caller is a member         |
| 404    | `NOT_FOUND`        | No access                  |

#### `DELETE /pantries/:pantryId/invites/:userId`

Revokes a **pending** invite. The row is kept with `status = REVOKED`.

- **Authentication:** Bearer. **Authorization:** **owner only**.
- **Path params:** `pantryId` (uuid), `userId` (uuid: the invited user). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl -X DELETE $API/pantries/$PANTRY_ID/invites/$USER_ID -H "Authorization: Bearer $TOKEN"
```

**204 No Content**

| Status | Code               | When                                                                            |
| ------ | ------------------ | ------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID                                                                    |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                           |
| 403    | `FORBIDDEN`        | Caller is a member                                                              |
| 404    | `NOT_FOUND`        | No access, or `Invite not found`                                                |
| 409    | `CONFLICT`         | `Invite is accepted; only pending invites can be revoked` (or declined/revoked) |

#### `GET /invites`

Lists invites the caller has received.

- **Authentication:** Bearer. **Authorization:** returns only the caller's invites.
- **Path params:** none. **Headers:** `Authorization`. **Body:** none.
- **Query params:** `status` (optional, as above), `page`, `pageSize`. Results are sorted by pantry name.

```bash
curl "$API/invites?status=PENDING" -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    {
      "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
      "pantryName": "Shared Kitchen",
      "userId": "cf70c6de-72c3-40fc-9368-e837524a3908",
      "status": "PENDING",
      "invitee": {
        "userId": "cf70c6de-72c3-40fc-9368-e837524a3908",
        "firstName": "Alan",
        "lastName": "Turing"
      },
      "invitedBy": {
        "userId": "ee5213cf-4809-4159-932f-a319db04e1f6",
        "firstName": "Grace",
        "lastName": "Murray Hopper"
      }
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 1, "totalPages": 1 }
}
```

| Status | Code               | When                     |
| ------ | ------------------ | ------------------------ |
| 400    | `VALIDATION_ERROR` | Invalid status or paging |
| 401    | `UNAUTHORIZED`     | Missing/invalid token    |

#### `PATCH /invites/:pantryId/:userId`

Accepts or declines an invite. Accepting adds the caller to `PantryMember` in the same transaction.

- **Authentication:** Bearer. **Authorization:** **the invited user only**. `:userId` must be the caller's own ID; anyone else gets `404`.
- **Path params:** `pantryId` (uuid), `userId` (uuid: the invited user, i.e. you). **Query params:** none.
- **Headers:** `Authorization`, `Content-Type: application/json`.

**Body**

| Field    | Type | Required | Rules                    |
| -------- | ---- | -------- | ------------------------ |
| `status` | enum | yes      | `ACCEPTED` or `DECLINED` |

```bash
curl -X PATCH $API/invites/$PANTRY_ID/$USER_ID \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"ACCEPTED"}'
```

**200 OK:** the updated invite:

```json
{
  "success": true,
  "data": {
    "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
    "pantryName": "Shared Kitchen",
    "userId": "cf70c6de-72c3-40fc-9368-e837524a3908",
    "status": "ACCEPTED",
    "invitee": {
      "userId": "cf70c6de-72c3-40fc-9368-e837524a3908",
      "firstName": "Alan",
      "lastName": "Turing"
    },
    "invitedBy": {
      "userId": "ee5213cf-4809-4159-932f-a319db04e1f6",
      "firstName": "Grace",
      "lastName": "Murray Hopper"
    }
  }
}
```

| Status | Code               | When                                                                     |
| ------ | ------------------ | ------------------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR` | `status must be one of: ACCEPTED, DECLINED`, invalid UUIDs               |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                    |
| 404    | `NOT_FOUND`        | `Invite not found` (doesn't exist, or it isn't the caller's invite)      |
| 409    | `CONFLICT`         | `Invite is accepted and can no longer be answered` (or declined/revoked) |

---

### Pantry foods

**Pantry food object**

| Field      | Type        | Description                                           |
| ---------- | ----------- | ----------------------------------------------------- |
| `pantryId` | uuid        |                                                       |
| `foodId`   | uuid        |                                                       |
| `quantity` | string      | Decimal, 3 decimal places (e.g. `"2.500"`)            |
| `notes`    | string/null | The item's note (1–500 characters), or `null`         |
| `food`     | object      | Catalog food summary (see [`GET /foods`](#get-foods)) |

#### `GET /pantries/:pantryId/foods`

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid). **Headers:** `Authorization`. **Body:** none.

**Query params**

| Param        | Type    | Default    | Description                      |
| ------------ | ------- | ---------- | -------------------------------- |
| `page`       | integer | `1`        |                                  |
| `pageSize`   | integer | `20`       | max 100                          |
| `search`     | string  | —          | Substring of the food name       |
| `brandId`    | uuid    | —          | Only foods of this brand         |
| `categoryId` | uuid    | —          | Only foods in this USDA category |
| `sortBy`     | enum    | `foodName` | `foodName` or `quantity`         |
| `sortOrder`  | enum    | `asc`      | `asc` or `desc`                  |

```bash
curl "$API/pantries/$PANTRY_ID/foods?sortBy=quantity&sortOrder=desc&pageSize=1" -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    {
      "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
      "foodId": "00000000-0000-4000-8000-000000040001",
      "quantity": "3.000",
      "notes": "Top shelf",
      "food": {
        "foodId": "00000000-0000-4000-8000-000000040001",
        "fdcId": 9000001,
        "foodName": "Rolled Oats",
        "brand": {
          "brandId": "00000000-0000-4000-8000-000000020002",
          "brandName": "Sunrise Farms"
        },
        "category": {
          "categoryId": "3f1c2a9e-5b7d-4e0a-9c61-2d8f4b7a1e05",
          "categoryName": "Cereal"
        },
        "servingSize": "40.000",
        "servingSizeUnit": {
          "unitId": "00000000-0000-4000-8000-000000010001",
          "unitName": "g"
        },
        "lastSyncedAt": "2026-10-25T23:29:30.020Z",
        "sourceType": "USDA_BRANDED",
        "createdBy": null,
        "createdAt": "2026-10-25T11:06:57.063Z"
      }
    }
  ],
  "meta": { "page": 1, "pageSize": 1, "totalItems": 2, "totalPages": 2 }
}
```

| Status | Code               | When                          |
| ------ | ------------------ | ----------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID, sort, or paging |
| 401    | `UNAUTHORIZED`     | Missing/invalid token         |
| 404    | `NOT_FOUND`        | No access to the pantry       |

#### `POST /pantries/:pantryId/foods`

Adds a food to a pantry, identified by **either** `foodId` (a food already in the database) **or** `fdcId` (a USDA FoodData Central id).

With `fdcId`, the API:

1. **Searches the local database** for a USDA food with that `fdc_id`. If found, it's used and USDA isn't contacted.
2. Otherwise **imports it from USDA FoodData Central** (`GET /food/{fdcId}`) in one transaction, creating the `food`, `usda_food`, brand, serving size and nutrient rows. See [USDA import](#usda-import).
3. Adds it to the pantry.

Later requests for the same `fdcId`, from any user or pantry, use the local copy. Pantry access is checked **before** USDA is contacted.

A food can be added to a pantry only once, because `(pantry_id, food_id)` is the primary key. To change the amount or note afterwards, use `PATCH`.

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid). **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body**

| Field      | Type             | Required                  | Rules                                                                                                         |
| ---------- | ---------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `foodId`   | uuid             | one of `foodId` / `fdcId` | A USDA food, or a user-defined food the caller can see (their own, or one already in a pantry they belong to) |
| `fdcId`    | integer          | one of `foodId` / `fdcId` | USDA FoodData Central id (1 – 2147483647). A Branded, Foundation or SR Legacy food                            |
| `quantity` | number or string | yes                       | Decimal ≥ 0, ≤ 9 integer digits, ≤ 3 decimal places                                                           |
| `notes`    | string           | no                        | ≤ 500 characters after trimming. A blank note is ignored                                                      |

```bash
curl -X POST $API/pantries/$PANTRY_ID/foods \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"foodId":"00000000-0000-4000-8000-000000040002","quantity":"2","notes":"Back of the fridge"}'

# By USDA FoodData Central id (imported from USDA the first time)
curl -X POST $API/pantries/$PANTRY_ID/foods \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"fdcId":2642521,"quantity":"1"}'
```

**201 Created** (same shape either way; an imported food has `sourceType: "USDA_BRANDED"` and its `fdcId`)

```json
{
  "success": true,
  "data": {
    "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
    "foodId": "00000000-0000-4000-8000-000000040002",
    "quantity": "2.000",
    "notes": "Back of the fridge",
    "food": {
      "foodId": "00000000-0000-4000-8000-000000040002",
      "fdcId": 9000002,
      "foodName": "Whole Milk",
      "brand": {
        "brandId": "00000000-0000-4000-8000-000000020002",
        "brandName": "Sunrise Farms"
      },
      "category": {
        "categoryId": "8a0d6e43-21c9-4f7b-b5e2-6c94d0f3a718",
        "categoryName": "Milk"
      },
      "servingSize": "240.000",
      "servingSizeUnit": {
        "unitId": "00000000-0000-4000-8000-000000010005",
        "unitName": "ml"
      },
      "lastSyncedAt": "2026-10-25T23:29:30.020Z",
      "sourceType": "USDA_BRANDED",
      "createdBy": null,
      "createdAt": "2026-10-25T11:06:57.063Z"
    }
  }
}
```

| Status | Code                    | When                                                                                                                                        |
| ------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`      | `quantity must be a non-negative decimal with at most 9 integer digits and 3 decimal places`, invalid `foodId`, `notes` over 500 characters |
| 401    | `UNAUTHORIZED`          | Missing/invalid token                                                                                                                       |
| 404    | `NOT_FOUND`             | No access to pantry, or `Food not found` (doesn't exist or isn't visible to the caller)                                                     |
| 409    | `CONFLICT`              | `This food is already in the pantry; use PATCH to change its quantity`                                                                      |
| 400    | `VALIDATION_ERROR`      | `Provide exactly one of foodId or fdcId`; `fdcId` not a positive integer                                                                    |
| 404    | `NOT_FOUND`             | `No USDA food with that fdcId` (FDC returned 404)                                                                                           |
| 422    | `UNSUPPORTED_USDA_FOOD` | The FDC food is from another dataset (e.g. `Survey (FNDDS)`)                                                                                |
| 502    | `USDA_UNAVAILABLE`      | FDC timed out, was unreachable, rate-limited the API key, or returned an error. Nothing is imported                                         |
| 503    | `USDA_IMPORT_DISABLED`  | The food isn't in the database and `FDC_API_KEY` isn't set                                                                                  |

#### USDA import

Generic foods (**Foundation** and **SR Legacy**) are imported from the local copy when it's loaded (complete, no USDA call), otherwise from the FDC API like branded foods. They have no brand, their category is their USDA food group ("Fruits and Fruit Juices"), and their serving comes from their household portions (see ERD assumption 26). `usda_food.data_type` records the dataset, and the API returns it as `usdaDataType`.

How an FDC **Branded** food maps to our tables:

| FDC field                                  | Stored as                                                                                                                                      |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `fdcId`                                    | `usda_food.fdc_id`; `last_synced_at` = import time                                                                                             |
| `description`                              | `food.food_name`                                                                                                                               |
| `brandName` (or `brandOwner` if empty)     | `food_brand` → an existing `brand` with the same name (case-insensitive), or a new one                                                         |
| `gtinUpc`                                  | `food_barcode.gtin`, as a 14-digit GTIN                                                                                                        |
| `brandedFoodCategory`                      | `food_category` → the `category` with the same normalized name (case-insensitive), or a new one. Values that aren't category names are skipped |
| `servingSize` + `servingSizeUnit`          | `serving_size`; unit codes are normalized (`GRM`→`g`, `MLT`→`ml`, `MG`→`mg`, `UG`→`µg`) and matched to `unit` by name, or created              |
| `foodNutrients[].nutrient.name`/`unitName` | an existing `nutrient` with the same name and unit (case-insensitive), or a new one                                                            |
| `foodNutrients[].amount`                   | `food_nutrient.amount`, **converted to per serving**: FDC gives branded nutrients per 100 g / 100 ml, so `amount × servingSize ÷ 100`          |

- If the serving isn't in grams or millilitres, the per-100 amounts can't be converted. The food is imported with its serving size but **no nutrients**.
- If there's no usable serving size, the food is imported with neither a serving size nor nutrients.
- Nutrient entries without a name, a unit we understand (g, mg, µg, kcal, kJ, IU) or a valid amount are skipped, as are duplicates.
- The whole import is one transaction, so a failure leaves nothing behind.
- If two requests import the same `fdcId` at once, the unique `fdc_id` lets one win, and the other uses its row.
- The API key is sent in the `X-Api-Key` header, never in the URL, so it can't leak into logs.
- Existing brands, units and nutrients are matched by name, so imports reuse seeded rows (e.g. `Protein`/`g`). Those names aren't unique in the ERD, so two imports racing on a brand-new brand could create duplicate brand rows. This is harmless, and cleanup is a data task.

#### `GET /pantries/:pantryId/foods/:foodId`

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid), `foodId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/pantries/$PANTRY_ID/foods/$FOOD_ID -H "Authorization: Bearer $TOKEN"
```

**200 OK:** `{ "success": true, "data": <Pantry food object> }` (same shape as the `POST` response).

| Status | Code               | When                                          |
| ------ | ------------------ | --------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID                                  |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                         |
| 404    | `NOT_FOUND`        | No access, or `Food not found in this pantry` |

#### `PATCH /pantries/:pantryId/foods/:foodId`

Changes the quantity, the note, or both (send at least one). The quantity is absolute: `0` is allowed and keeps the row. Both changes are written in one transaction.

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid), `foodId` (uuid). **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body**

| Field      | Type             | Required | Rules                                                                      |
| ---------- | ---------------- | -------- | -------------------------------------------------------------------------- |
| `quantity` | number or string | no¹      | Decimal ≥ 0, ≤ 9 integer digits, ≤ 3 decimal places                        |
| `notes`    | string/null      | no¹      | ≤ 500 characters after trimming. `null` or a blank string removes the note |

¹ At least one of `quantity` and `notes` is required.

```bash
curl -X PATCH $API/pantries/$PANTRY_ID/foods/$FOOD_ID \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"quantity":"1.75","notes":"Opened Monday"}'

# Remove the note, keep the quantity
curl -X PATCH $API/pantries/$PANTRY_ID/foods/$FOOD_ID \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"notes":null}'
```

**200 OK:** the pantry food, e.g. with `"quantity": "1.750"` and `"notes": "Opened Monday"`.

| Status | Code               | When                                                                                                     |
| ------ | ------------------ | -------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | `Provide quantity and/or notes`, negative or invalid quantity, `notes` over 500 characters, extra fields |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                                                    |
| 404    | `NOT_FOUND`        | No access, or `Food not found in this pantry`                                                            |

#### `DELETE /pantries/:pantryId/foods/:foodId`

Removes a food from the pantry. The food itself (USDA or user-defined) isn't touched.

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid), `foodId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl -X DELETE $API/pantries/$PANTRY_ID/foods/$FOOD_ID -H "Authorization: Bearer $TOKEN"
```

**204 No Content**

| Status | Code               | When                                          |
| ------ | ------------------ | --------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID                                  |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                         |
| 404    | `NOT_FOUND`        | No access, or `Food not found in this pantry` |

#### `GET /pantries/:pantryId/foods/barcode/:code`

Finds the pantry items for a package's barcode, e.g. to use one up ([consume](#post-pantriespantryidfoodsfoodidconsume)) or remove it ([`DELETE`](#delete-pantriespantryidfoodsfoodid)) after scanning it. Accepts UPC-A, UPC-E, EAN-8, EAN-13 and GTIN-14, with or without leading zeros.

A food matches if its stored barcode (`food_barcode`, saved when a branded USDA food is imported) is the scanned code, or if it's the USDA product with that barcode in the local copy. Custom foods and generic foods have no barcode. Usually one item is returned; an empty list means nothing in this pantry has that barcode.

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid), `code` (6–14 digits).

```bash
curl $API/pantries/$PANTRY_ID/foods/barcode/016000275263 -H "Authorization: Bearer $TOKEN"
```

**200 OK:** `{ "success": true, "data": [<Pantry food object>, ...] }`

| Status | Code               | When                                     |
| ------ | ------------------ | ---------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID, `code must be 6-14 digits` |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                    |
| 404    | `NOT_FOUND`        | No access to the pantry                  |

#### `POST /pantries/:pantryId/foods/bulk`

Adds several foods at once, e.g. everything on a receipt. Unlike `POST /pantries/:pantryId/foods`:

- A food that's **already in the pantry gets the amount added** to its quantity (no `409`).
- The same food listed twice is added once, with the amounts summed.
- Each item can carry the `receiptLine` it came from. It's remembered per user (`receipt_line_match`), so [`POST /receipts/match`](#post-receiptsmatch) suggests the same food for that line next time.

`fdcId` items are resolved first (local, or imported like `POST /pantries/:pantryId/foods`), one at a time. Then every quantity change and remembered line is written in one transaction, so either all items are added or none are.

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid). **Headers:** `Authorization`, `Content-Type: application/json`.

**Body:** `{ "items": [ ... ] }` with 1–100 items:

| Field         | Type             | Required                  | Rules                                                            |
| ------------- | ---------------- | ------------------------- | ---------------------------------------------------------------- |
| `foodId`      | uuid             | one of `foodId` / `fdcId` | A food the caller can see                                        |
| `fdcId`       | integer          | one of `foodId` / `fdcId` | USDA FoodData Central id                                         |
| `quantity`    | number or string | yes                       | Amount to add: decimal **> 0**, ≤ 9 integer digits, ≤ 3 decimals |
| `receiptLine` | string           | no                        | 1–200 characters; the receipt text to remember                   |

```bash
curl -X POST $API/pantries/$PANTRY_ID/foods/bulk \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"items":[{"fdcId":2676443,"quantity":"2","receiptLine":"GV WHL MLK GAL"},{"foodId":"00000000-0000-4000-8000-000000040001","quantity":"1"}]}'
```

**200 OK:** `{ "success": true, "data": [<Pantry food object>, ...] }`, the resulting rows for the foods in the request, sorted by name.

| Status          | Code               | When                                                                                                                               |
| --------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| 400             | `VALIDATION_ERROR` | Empty or > 100 items, `Provide exactly one of foodId or fdcId` (`items.N.foodId`), quantity ≤ 0, or a new total over 999999999.999 |
| 401             | `UNAUTHORIZED`     | Missing/invalid token                                                                                                              |
| 404             | `NOT_FOUND`        | No access to the pantry, `Food not found (items.N)`, or an unknown `fdcId`                                                         |
| 422 / 502 / 503 | (as `POST`)        | Importing an `fdcId` failed (see [`POST /pantries/:pantryId/foods`](#post-pantriespantryidfoods))                                  |

#### `POST /pantries/:pantryId/foods/:foodId/consume`

Subtracts `amount` from the quantity. The subtraction is atomic: a conditional update means concurrent requests can't push the quantity below zero. **If the quantity reaches exactly 0, the `PantryFood` row is deleted** and the response has `removed: true`. Asking for more than is available returns `409` and changes nothing.

- **Authentication:** Bearer. **Authorization:** owner or member.
- **Path params:** `pantryId` (uuid), `foodId` (uuid). **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body**

| Field    | Type             | Required | Rules                                                   |
| -------- | ---------------- | -------- | ------------------------------------------------------- |
| `amount` | number or string | yes      | Decimal **> 0**, ≤ 3 decimal places, ≤ current quantity |

```bash
curl -X POST $API/pantries/$PANTRY_ID/foods/$FOOD_ID/consume \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"amount":"0.5"}'
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "pantryId": "7c696fdd-2638-4084-a8eb-0bf482594ab3",
    "foodId": "00000000-0000-4000-8000-000000040002",
    "consumed": "0.500",
    "quantity": "1.250",
    "removed": false
  }
}
```

When the last of it is consumed:

```json
{
  "success": true,
  "data": {
    "pantryId": "7c696fdd-...",
    "foodId": "00000000-...-000000040002",
    "consumed": "1.250",
    "quantity": "0.000",
    "removed": true
  }
}
```

| Status | Code               | When                                          |
| ------ | ------------------ | --------------------------------------------- |
| 400    | `VALIDATION_ERROR` | `amount must be a decimal greater than 0 ...` |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                         |
| 404    | `NOT_FOUND`        | No access, or `Food not found in this pantry` |
| 409    | `CONFLICT`         | `Cannot consume 5.000; only 1.250 available`  |

---

### Grocery list

Each pantry has a grocery list, shared by its members. A food goes on it, unchecked, when it's removed from the pantry ([`DELETE`](#delete-pantriespantryidfoodsfoodid)) or the last of it is [consumed](#post-pantriespantryidfoodsfoodidconsume), and comes off when it's added to that pantry again (one at a time or in bulk). Changing the list never changes the pantry.

**Grocery item object**

| Field        | Type    | Notes                        |
| ------------ | ------- | ---------------------------- |
| `pantryId`   | uuid    |                              |
| `pantryName` | string  |                              |
| `foodId`     | uuid    |                              |
| `checked`    | boolean | Ticked off                   |
| `food`       | object  | As in a pantry food's `food` |

| Endpoint                                           | Body                  | Success                                                                                                        |
| -------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `GET /grocery-items`                               |                       | `200`: items of every pantry you own or belong to, sorted by pantry, then food. Paginated (`page`, `pageSize`) |
| `PATCH /pantries/:pantryId/grocery-items/:foodId`  | `{ "checked": true }` | `200`: the item                                                                                                |
| `DELETE /pantries/:pantryId/grocery-items/:foodId` |                       | `204`                                                                                                          |
| `DELETE /pantries/:pantryId/grocery-items`         |                       | `204`: the whole list is emptied (also when it already was)                                                    |

| Status | Code               | When                                                         |
| ------ | ------------------ | ------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR` | An id isn't a UUID, or `checked` isn't a boolean             |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                        |
| 404    | `NOT_FOUND`        | No access, or `Food not found on this pantry's grocery list` |

---

### Recipes

Recipes are from the [Wikibooks Cookbook](https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents) by its contributors, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Every recipe credits and links its page, and our reformatted text is under the same license. Pictures (which have their own licenses) aren't used.

**Loading.** Download `enwikibooks-latest-pages-articles.xml.bz2` (about 204 MB) from <https://dumps.wikimedia.org/enwikibooks/latest/>, then:

```sh
pnpm --filter api recipes:load ~/Downloads/enwikibooks-latest-pages-articles.xml.bz2
```

Loading again updates recipes and keeps ratings, reports and what admins removed. The November 2026 file has 3,818 recipes, of which 1,051 are published (about 31 MB in all) and 265 more wait for approval.

**Publishing without review** ([`src/recipes/import`](src/recipes/import)). A recipe is published only if it passes every check; the rest are `HELD`, with reasons:

- **Form:** at least 3 ingredients and 3 steps, readable, finished, not needing another recipe, not a duplicate, not copied or adapted from elsewhere, and every ingredient recognized (optional ones too), called for by at least 3 recipes, mostly with amounts, and used in the steps. Conversions and temperatures have to agree ("¼ teaspoon (60 ml)" doesn't).
- **Safety:** nothing about canning, fermenting, curing, raw meat, fish, eggs or milk, making cheese, yogurt or alcohol, spirits, deep frying, offal or game, food left out, foraging, flambés, infants, pets or health claims. Meat and fish must say how long to cook or how to tell it's done, never below USDA's temperatures, without rinsing raw meat, reusing its marinade or marinating it unrefrigerated. The temperatures shown come from a fixed list, not the recipe.

**Raw meat and fish** that pass are held as well (`MEAT_OR_FISH`) until an admin approves that version of the page.

These are word rules, so they can miss things: users can report recipes, and admins can spot-check a random sample. `SAFETY` or `COPYRIGHT` reports hide a recipe at once and three of any kind do too, as do three ratings averaging below 2, until an admin approves it. An approved version only hides at three reports.

**Matching** ([`ingredient-names.ts`](src/recipes/ingredient-names.ts)). Ingredients are the Cookbook's own ingredient pages. A pantry food counts as an ingredient if its name ends in one of that ingredient's names ("Cheese, cheddar, sharp" is cheddar cheese and cheese; "Apple Juice" isn't apple). Foods with none left don't count, optional ingredients and staples (salt, pepper, water, oil) aren't needed, and either of "jelly or jam" will do.

**Recommending** ([`recommend.ts`](src/recipes/recommend.ts)). An ingredient counts for more the fewer recipes call for it, so having the bananas says more than having the sugar. A recipe scores for how much of it the pantry has (0.55), how much of the pantry it uses (0.45) and its ratings (up to 0.1 either way, as if it also had three 3-star ratings), less 0.2 if it's a single ingredient. At least a quarter of it (by weight) must be in the pantry, with at most 5 ingredients to buy. Picks are then varied: one that shares ingredients with an earlier pick drops by up to 0.35. Recipes the user reported or rated 1–2 stars are left out. It uses no AI service, and foods have no expiration dates to go by.

| Endpoint                                                          | What it does                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /recipes?pantryId=&haveAll=&search=&page=&pageSize=`         | Published recipes: with a pantry, what it has most of first; otherwise best rated first (unrated count as 3 stars). `haveAll=true` (with a pantry): only ones it has everything for                                                                       |
| `GET /pantries/:pantryId/recipes/recommended?limit=&haveAll=`     | Recommended recipes (6, up to 24), each with what it `uses` from the pantry and what's `missing`. `haveAll=true`: only ones with nothing to buy                                                                                                           |
| `GET /recipes/:recipeId?pantryId=`                                | Lines (with `have` for the pantry), `temperatures`, `rating`, `myStars`, `reported`, `source`                                                                                                                                                             |
| `POST /recipes/:recipeId/rating`                                  | `{ "stars": 1–5 }` → `{ average, count }`; `DELETE` takes it back                                                                                                                                                                                         |
| `POST /recipes/:recipeId/reports`                                 | `{ "reason": "SAFETY" \| "WRONG" \| "COPYRIGHT" \| "OTHER" }` → `204`; 10 an hour per client                                                                                                                                                              |
| `POST /pantries/:pantryId/recipes/:recipeId/groceries`            | Puts what's missing on the grocery list → `{ added: [names] }`                                                                                                                                                                                            |
| `GET /grocery-ingredients`                                        | Those ingredients, on every list you can see. `PATCH` (`{ checked }`) and `DELETE` one under `/pantries/:pantryId/grocery-ingredients/:ingredientId`; `DELETE /pantries/:pantryId/grocery-items` empties both lists. Adding a matching food takes one off |
| `GET /admin/recipes?status=&search=`, `GET /admin/recipes/counts` | Admins: `PUBLISHED`, `SAMPLE` (unreviewed, random order), `REVIEW` (only need approval), `HELD` (other reasons), `HIDDEN`, `REMOVED`                                                                                                                      |
| `POST /admin/recipes/:recipeId/approve`, `/remove`                | Admins: publish and clear reports, or take it off for good                                                                                                                                                                                                |

---

### Foods

A food is either:

- **`USDA_BRANDED`**: a FoodData Central branded food. It has an `fdcId`, no `createdBy`, and is **read-only** through the API (it comes from the seed, and later from an FDC sync). Every user can see USDA foods.
- **`USER_DEFINED`**: a food a user created with `POST /foods`. It has no `fdcId`, `createdBy` is the creator, and `lastSyncedAt` is always `null`. Brand, serving size and nutrients are optional.

**Who can see and change user-defined foods**

| Caller                                                 | See it (`GET`, list, add to a pantry) | Change it (`PATCH`, `DELETE`) |
| ------------------------------------------------------ | :-----------------------------------: | :---------------------------: |
| The creator                                            |                  ✅                   |              ✅               |
| A member (or owner) of a pantry that contains the food |                  ✅                   |              403              |
| Anyone else                                            |                  404                  |              404              |

USDA foods are visible to everyone, and `PATCH`/`DELETE` on them returns `403 USDA foods are read-only`.

**Food object**

| Field             | Type         | Description                                                                                  |
| ----------------- | ------------ | -------------------------------------------------------------------------------------------- |
| `foodId`          | uuid         |                                                                                              |
| `sourceType`      | enum         | `USDA_BRANDED` or `USER_DEFINED`                                                             |
| `fdcId`           | integer/null | FoodData Central id (unique). `null` for user-defined foods                                  |
| `barcode`         | string/null  | Barcode as a 14-digit GTIN (branded USDA foods; saved on import), or `null`                  |
| `usdaDataType`    | enum/null    | USDA dataset: `BRANDED`, `FOUNDATION` or `SR_LEGACY`. `null` for user-defined foods          |
| `foodName`        | string       |                                                                                              |
| `brand`           | object/null  | `{ brandId, brandName }`, or `null`                                                          |
| `category`        | object/null  | USDA category `{ categoryId, categoryName }`, or `null`                                      |
| `servingSize`     | string/null  | Decimal, 3 decimal places, or `null`                                                         |
| `servingSizeUnit` | object/null  | `{ unitId, unitName }`, or `null` (set exactly when `servingSize` is)                        |
| `lastSyncedAt`    | string/null  | ISO timestamp of the last FDC sync. Always set for USDA foods, `null` for user-defined foods |
| `createdBy`       | uuid/null    | Creator of a user-defined food. `null` for USDA foods                                        |
| `createdAt`       | string       | ISO timestamp                                                                                |
| `nutrients`       | array        | Detail responses only (`GET /foods/:foodId`, `POST`, `PATCH`). May be empty                  |

#### `GET /foods`

Lists the foods the caller can see: every USDA food, the caller's own user-defined foods, and user-defined foods in pantries the caller belongs to.

- **Authentication:** Bearer. **Authorization:** any user (results limited to visible foods).
- **Path params:** none. **Headers:** `Authorization`. **Body:** none.

**Query params**

| Param        | Type    | Default    | Description                                                                                                               |
| ------------ | ------- | ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| `page`       | integer | `1`        |                                                                                                                           |
| `pageSize`   | integer | `20`       | max 100                                                                                                                   |
| `search`     | string  | —          | Substring of `foodName`, case-insensitive                                                                                 |
| `sourceType` | enum    | —          | `USDA_BRANDED` or `USER_DEFINED`                                                                                          |
| `mine`       | boolean | —          | `true`: only foods the caller created                                                                                     |
| `brandId`    | uuid    | —          | Only this brand                                                                                                           |
| `categoryId` | uuid    | —          | Only this USDA category                                                                                                   |
| `unitId`     | uuid    | —          | Only foods whose serving size uses this unit                                                                              |
| `fdcId`      | integer | —          | Exact FoodData Central id                                                                                                 |
| `sortBy`     | enum    | `foodName` | `foodName`, `fdcId`, `lastSyncedAt`, `createdAt` (for the USDA-only `fdcId`/`lastSyncedAt`, user-defined foods sort last) |
| `sortOrder`  | enum    | `asc`      | `asc` or `desc`                                                                                                           |

```bash
curl "$API/foods?search=milk&page=1&pageSize=1" -H "Authorization: Bearer $TOKEN"
curl "$API/foods?mine=true&sortBy=createdAt&sortOrder=desc" -H "Authorization: Bearer $TOKEN"
```

**200 OK** (`?search=milk&pageSize=1`)

```json
{
  "success": true,
  "data": [
    {
      "foodId": "00000000-0000-4000-8000-000000040002",
      "sourceType": "USDA_BRANDED",
      "fdcId": 9000002,
      "foodName": "Whole Milk",
      "brand": {
        "brandId": "00000000-0000-4000-8000-000000020002",
        "brandName": "Sunrise Farms"
      },
      "category": {
        "categoryId": "8a0d6e43-21c9-4f7b-b5e2-6c94d0f3a718",
        "categoryName": "Milk"
      },
      "servingSize": "240.000",
      "servingSizeUnit": {
        "unitId": "00000000-0000-4000-8000-000000010005",
        "unitName": "ml"
      },
      "lastSyncedAt": "2026-10-25T23:29:30.020Z",
      "createdBy": null,
      "createdAt": "2026-10-25T11:06:57.063Z"
    }
  ],
  "meta": { "page": 1, "pageSize": 1, "totalItems": 1, "totalPages": 1 }
}
```

| Status | Code               | When                                                                                                           |
| ------ | ------------------ | -------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid `brandId`/`categoryId`/`unitId`, `fdcId < 1`, unknown `sourceType`/`sortBy`, `mine` not `true`/`false` |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                                                          |

#### `POST /foods`

Creates a **user-defined** food owned by the caller. The server sets `sourceType = USER_DEFINED`, `createdBy`, `createdAt`, `fdcId = null` and `lastSyncedAt = null`. Sending any of those fields is rejected. The food and its nutrient rows are written atomically.

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** none. **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body**

| Field                    | Type               | Required | Rules                                                                             |
| ------------------------ | ------------------ | -------- | --------------------------------------------------------------------------------- |
| `foodName`               | string             | yes      | 1–200 chars after trimming                                                        |
| `brandId`                | uuid/null          | no       | Existing brand                                                                    |
| `categoryId`             | uuid/null          | no       | Existing USDA category (see [`GET /categories`](#get-categories))                 |
| `servingSize`            | number/string/null | no       | Decimal > 0, ≤ 7 integer digits, ≤ 3 decimal places. Requires `servingSizeUnitId` |
| `servingSizeUnitId`      | uuid/null          | no       | Existing unit. Requires `servingSize`                                             |
| `nutrients`              | array              | no       | ≤ 100 items, each nutrient at most once                                           |
| `nutrients[].nutrientId` | uuid               | yes      | Existing nutrient                                                                 |
| `nutrients[].amount`     | number/string      | yes      | Amount per serving: decimal ≥ 0, ≤ 10 integer digits, ≤ 4 decimal places          |

**Example request**

```json
{
  "foodName": "Grandma's Granola",
  "brandId": "00000000-0000-4000-8000-000000020001",
  "servingSize": "55",
  "servingSizeUnitId": "00000000-0000-4000-8000-000000010001",
  "nutrients": [
    { "nutrientId": "00000000-0000-4000-8000-000000030001", "amount": 240 },
    { "nutrientId": "00000000-0000-4000-8000-000000030002", "amount": "6.25" }
  ]
}
```

```bash
curl -X POST $API/foods \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"foodName":"Leftover Chili"}'
```

**201 Created** (for the example request above)

```json
{
  "success": true,
  "data": {
    "foodId": "1afe1659-fb02-41b5-85fc-feeefd658a90",
    "sourceType": "USER_DEFINED",
    "fdcId": null,
    "foodName": "Grandma's Granola",
    "brand": {
      "brandId": "00000000-0000-4000-8000-000000020001",
      "brandName": "Generic"
    },
    "servingSize": "55.000",
    "servingSizeUnit": {
      "unitId": "00000000-0000-4000-8000-000000010001",
      "unitName": "g"
    },
    "lastSyncedAt": null,
    "createdBy": "a0635e94-8153-4079-a510-615e3ac59de0",
    "createdAt": "2026-10-25T11:11:45.894Z",
    "nutrients": [
      {
        "nutrientId": "00000000-0000-4000-8000-000000030001",
        "nutrientName": "Energy",
        "amount": "240.0000",
        "unit": {
          "unitId": "00000000-0000-4000-8000-000000010004",
          "unitName": "kcal"
        }
      },
      {
        "nutrientId": "00000000-0000-4000-8000-000000030002",
        "nutrientName": "Protein",
        "amount": "6.2500",
        "unit": {
          "unitId": "00000000-0000-4000-8000-000000010001",
          "unitName": "g"
        }
      }
    ]
  }
}
```

A minimal food (`{"foodName":"Leftover Chili"}`) comes back with `brand`, `servingSize` and `servingSizeUnit` set to `null` and `nutrients: []`.

| Status | Code               | When                                                                                                                                                                                                                           |
| ------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR` | Blank or too-long name; `servingSize` without `servingSizeUnitId` (or the reverse); size ≤ 0; duplicate `nutrientId`; invalid amounts (`nutrients.0.amount`); `fdcId`, `sourceType`, `createdBy` or `lastSyncedAt` in the body |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                                                                                                                                                                          |
| 404    | `NOT_FOUND`        | `Brand not found`, `Unit not found` or `Nutrient not found`                                                                                                                                                                    |

#### `GET /foods/:foodId`

Returns the food plus its nutrients (from `FoodNutrient`), sorted by nutrient name.

- **Authentication:** Bearer. **Authorization:** the food must be visible to the caller (see the table above).
- **Path params:** `foodId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/foods/00000000-0000-4000-8000-000000040001 -H "Authorization: Bearer $TOKEN"
```

**200 OK** (nutrients shortened)

```json
{
  "success": true,
  "data": {
    "foodId": "00000000-0000-4000-8000-000000040001",
    "sourceType": "USDA_BRANDED",
    "fdcId": 9000001,
    "foodName": "Rolled Oats",
    "brand": {
      "brandId": "00000000-0000-4000-8000-000000020002",
      "brandName": "Sunrise Farms"
    },
    "servingSize": "40.000",
    "servingSizeUnit": {
      "unitId": "00000000-0000-4000-8000-000000010001",
      "unitName": "g"
    },
    "lastSyncedAt": "2026-10-25T23:29:30.020Z",
    "createdBy": null,
    "createdAt": "2026-10-25T11:06:57.063Z",
    "nutrients": [
      {
        "nutrientId": "00000000-0000-4000-8000-000000030001",
        "nutrientName": "Energy",
        "amount": "150.0000",
        "unit": {
          "unitId": "00000000-0000-4000-8000-000000010004",
          "unitName": "kcal"
        }
      },
      {
        "nutrientId": "00000000-0000-4000-8000-000000030002",
        "nutrientName": "Protein",
        "amount": "5.0000",
        "unit": {
          "unitId": "00000000-0000-4000-8000-000000010001",
          "unitName": "g"
        }
      }
    ]
  }
}
```

| Status | Code               | When                                                           |
| ------ | ------------------ | -------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | `foodId must be a valid UUID`                                  |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                          |
| 404    | `NOT_FOUND`        | `Food not found`: doesn't exist or isn't visible to the caller |

#### `PATCH /foods/:foodId`

Updates a user-defined food. Omitted fields stay as they are. `null` clears `brandId`; clearing both `servingSize` and `servingSizeUnitId` deletes the food's `serving_size` row. `nutrients` **replaces** the whole nutrient list, and `[]` removes all nutrient data. The update runs in one transaction.

- **Authentication:** Bearer. **Authorization:** **the creator only**.
- **Path params:** `foodId` (uuid). **Query params:** none. **Headers:** `Authorization`, `Content-Type: application/json`.

**Body** (at least one field; same rules as `POST /foods`)

| Field               | Type               | Notes                                                              |
| ------------------- | ------------------ | ------------------------------------------------------------------ |
| `foodName`          | string             | Can't be `null`                                                    |
| `brandId`           | uuid/null          | `null` removes the brand                                           |
| `servingSize`       | number/string/null | After the update, size and unit must both be set or both be `null` |
| `servingSizeUnitId` | uuid/null          | As above                                                           |
| `nutrients`         | array              | Replaces all nutrient rows. Can't be `null`                        |

```bash
curl -X PATCH $API/foods/1afe1659-fb02-41b5-85fc-feeefd658a90 \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"foodName":"Maple Granola","brandId":null,"nutrients":[{"nutrientId":"00000000-0000-4000-8000-000000030005","amount":12}]}'
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "foodId": "1afe1659-fb02-41b5-85fc-feeefd658a90",
    "sourceType": "USER_DEFINED",
    "fdcId": null,
    "foodName": "Maple Granola",
    "brand": null,
    "servingSize": "55.000",
    "servingSizeUnit": {
      "unitId": "00000000-0000-4000-8000-000000010001",
      "unitName": "g"
    },
    "lastSyncedAt": null,
    "createdBy": "a0635e94-8153-4079-a510-615e3ac59de0",
    "createdAt": "2026-10-25T11:11:45.894Z",
    "nutrients": [
      {
        "nutrientId": "00000000-0000-4000-8000-000000030005",
        "nutrientName": "Total sugars",
        "amount": "12.0000",
        "unit": {
          "unitId": "00000000-0000-4000-8000-000000010001",
          "unitName": "g"
        }
      }
    ]
  }
}
```

| Status | Code               | When                                                                                         |
| ------ | ------------------ | -------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Empty body, `foodName: null`, `nutrients: null`, serving size without unit, forbidden fields |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                                        |
| 403    | `FORBIDDEN`        | `USDA foods are read-only`, or `Only the user who created this food can change it`           |
| 404    | `NOT_FOUND`        | Food not visible to the caller; unknown brand, unit or nutrient                              |

#### `DELETE /foods/:foodId`

Deletes a user-defined food and its nutrient rows. A food that is still in any pantry can't be deleted; remove it from those pantries first.

- **Authentication:** Bearer. **Authorization:** **the creator only**.
- **Path params:** `foodId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl -X DELETE $API/foods/1afe1659-fb02-41b5-85fc-feeefd658a90 -H "Authorization: Bearer $TOKEN"
```

**204 No Content**

| Status | Code               | When                                                                       |
| ------ | ------------------ | -------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID                                                               |
| 401    | `UNAUTHORIZED`     | Missing/invalid token                                                      |
| 403    | `FORBIDDEN`        | USDA food, or the caller isn't the creator                                 |
| 404    | `NOT_FOUND`        | Food not visible to the caller                                             |
| 409    | `CONFLICT`         | `This food is in 1 pantry; remove it from every pantry before deleting it` |

---

### Catalog lookups (brands, nutrients, units, categories)

These are read-only and filled by the seed script. Every endpoint requires a Bearer token and is open to any authenticated user.

#### `GET /brands`

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** none. **Headers:** `Authorization`. **Body:** none.
- **Query params:** `page`, `pageSize`, `search` (brand name), `sortBy` (`brandName`), `sortOrder`.

```bash
curl "$API/brands?pageSize=2" -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    {
      "brandId": "00000000-0000-4000-8000-000000020001",
      "brandName": "Generic"
    },
    {
      "brandId": "00000000-0000-4000-8000-000000020003",
      "brandName": "Green Valley"
    }
  ],
  "meta": { "page": 1, "pageSize": 2, "totalItems": 4, "totalPages": 2 }
}
```

| Status | Code               | When                  |
| ------ | ------------------ | --------------------- |
| 400    | `VALIDATION_ERROR` | Invalid query params  |
| 401    | `UNAUTHORIZED`     | Missing/invalid token |

#### `GET /brands/:brandId`

`foodCount` counts only the foods the caller can see (USDA foods plus visible user-defined foods).

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** `brandId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/brands/00000000-0000-4000-8000-000000020002 -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "brandId": "00000000-0000-4000-8000-000000020002",
    "brandName": "Sunrise Farms",
    "foodCount": 3
  }
}
```

| Status | Code               | When                  |
| ------ | ------------------ | --------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID          |
| 401    | `UNAUTHORIZED`     | Missing/invalid token |
| 404    | `NOT_FOUND`        | `Brand not found`     |

#### `GET /nutrients`

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** none. **Headers:** `Authorization`. **Body:** none.
- **Query params:** `page`, `pageSize`, `search` (nutrient name), `unitId` (uuid), `sortBy` (`nutrientName`), `sortOrder`.

```bash
curl "$API/nutrients?unitId=00000000-0000-4000-8000-000000010002" -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    {
      "nutrientId": "00000000-0000-4000-8000-000000030008",
      "nutrientName": "Calcium, Ca",
      "unit": {
        "unitId": "00000000-0000-4000-8000-000000010002",
        "unitName": "mg"
      }
    },
    {
      "nutrientId": "00000000-0000-4000-8000-000000030007",
      "nutrientName": "Sodium, Na",
      "unit": {
        "unitId": "00000000-0000-4000-8000-000000010002",
        "unitName": "mg"
      }
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 2, "totalPages": 1 }
}
```

| Status | Code               | When                  |
| ------ | ------------------ | --------------------- |
| 400    | `VALIDATION_ERROR` | Invalid query params  |
| 401    | `UNAUTHORIZED`     | Missing/invalid token |

#### `GET /nutrients/:nutrientId`

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** `nutrientId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/nutrients/00000000-0000-4000-8000-000000030002 -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "nutrientId": "00000000-0000-4000-8000-000000030002",
    "nutrientName": "Protein",
    "unit": {
      "unitId": "00000000-0000-4000-8000-000000010001",
      "unitName": "g"
    }
  }
}
```

| Status | Code               | When                  |
| ------ | ------------------ | --------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID          |
| 401    | `UNAUTHORIZED`     | Missing/invalid token |
| 404    | `NOT_FOUND`        | `Nutrient not found`  |

#### `GET /units`

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** none. **Headers:** `Authorization`. **Body:** none.
- **Query params:** `page`, `pageSize`, `search` (unit name), `sortBy` (`unitName`), `sortOrder`.

```bash
curl "$API/units?pageSize=2" -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    { "unitId": "00000000-0000-4000-8000-000000010001", "unitName": "g" },
    { "unitId": "00000000-0000-4000-8000-000000010004", "unitName": "kcal" }
  ],
  "meta": { "page": 1, "pageSize": 2, "totalItems": 5, "totalPages": 3 }
}
```

| Status | Code               | When                  |
| ------ | ------------------ | --------------------- |
| 400    | `VALIDATION_ERROR` | Invalid query params  |
| 401    | `UNAUTHORIZED`     | Missing/invalid token |

#### `GET /units/:unitId`

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** `unitId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/units/00000000-0000-4000-8000-000000010001 -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": { "unitId": "00000000-0000-4000-8000-000000010001", "unitName": "g" }
}
```

| Status | Code               | When                  |
| ------ | ------------------ | --------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID          |
| 401    | `UNAUTHORIZED`     | Missing/invalid token |
| 404    | `NOT_FOUND`        | `Unit not found`      |

#### `GET /categories`

Lists the USDA FoodData Central branded-food categories (see [where they come from](#9-seed-commands)). These are the only values `categoryId` accepts.

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** none. **Headers:** `Authorization`. **Body:** none.
- **Query params:** `page`, `pageSize`, `search` (category name, case-insensitive), `sortBy` (`categoryName`), `sortOrder`.

```bash
curl "$API/categories?search=milk&pageSize=2" -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    {
      "categoryId": "8a0d6e43-21c9-4f7b-b5e2-6c94d0f3a718",
      "categoryName": "Milk"
    },
    {
      "categoryId": "c27b9f10-4e5a-4d38-8f6b-93a1e0d5c4b2",
      "categoryName": "Milk Additives"
    }
  ],
  "meta": { "page": 1, "pageSize": 2, "totalItems": 4, "totalPages": 2 }
}
```

Category IDs are generated when the migration runs, so they differ between databases. Look them up by name.

| Status | Code               | When                  |
| ------ | ------------------ | --------------------- |
| 400    | `VALIDATION_ERROR` | Invalid query params  |
| 401    | `UNAUTHORIZED`     | Missing/invalid token |

#### `GET /categories/:categoryId`

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** `categoryId` (uuid). **Query params:** none. **Headers:** `Authorization`. **Body:** none.

```bash
curl $API/categories/$CATEGORY_ID -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": {
    "categoryId": "8a0d6e43-21c9-4f7b-b5e2-6c94d0f3a718",
    "categoryName": "Milk"
  }
}
```

| Status | Code               | When                  |
| ------ | ------------------ | --------------------- |
| 400    | `VALIDATION_ERROR` | Invalid UUID          |
| 401    | `UNAUTHORIZED`     | Missing/invalid token |
| 404    | `NOT_FOUND`        | `Category not found`  |

---

### USDA search

#### `GET /usda/foods`

Searches USDA FoodData Central foods (branded, plus Foundation / SR Legacy generic foods when they're loaded), so users can find a food and then add it with [`POST /pantries/:pantryId/foods`](#post-pantriespantryidfoods) and its `fdcId`. Search doesn't write anything to the database.

- **With the local copy loaded** ([`pnpm db:load-usda`](#loading-the-usda-data)), it searches Postgres: every word (3+ letters, stemmed so `strawberry` also finds `strawberries`) must appear in the name or brand, in any order. Results are ranked by trigram similarity to the name and brand, to the name alone (so a product beats a brand that merely contains the word), and to the first part of the name, which USDA's generic names lead with (`Lemons, raw` before `Lemon peel, raw`). **Foundation Foods are preferred whenever one matches:** results get a bonus by dataset (Foundation +1.5, SR Legacy +0.5, branded 0) and raw foods a small one, so `bananas`, `milk` or `chicken breast` list Foundation foods first, then SR Legacy, then branded products. Every result already contains all the query's words, so the bonus only reorders relevant matches; a query naming a brand (`cheerios`, `great value whole milk`) still returns the branded products, since no Foundation food contains those words. If nothing matches, a typo-tolerant trigram search runs instead (word similarity ≥ 0.4), e.g. `cheerois` finds Cheerios. No USDA calls are made, and `householdServing` is `null`.
- **With only Foundation / SR Legacy loaded** (no Branded Foods), up to 5 local generic foods that contain every word (no typo-tolerant fallback, so a brand name doesn't lead with unrelated foods) come first, followed by live branded results. Pages are cut from that combined list, so paging through it neither skips nor repeats a result, and `totalItems` counts both.
- **Otherwise** it calls the live FDC API (`GET /foods/search?dataType=Branded`).

- **Authentication:** Bearer. **Authorization:** any user.
- **Path params:** none. **Headers:** `Authorization`. **Body:** none.
- **Rate limit:** 30 requests per minute per client IP, to protect the shared USDA API key (USDA allows about 1,000 requests per hour per key). Live results are cached in memory for 10 minutes (up to 200 searches), and cached answers don't call USDA.

**Query params**

| Param      | Type    | Default | Description                                   |
| ---------- | ------- | ------- | --------------------------------------------- |
| `query`    | string  | —       | **Required.** 2–100 characters after trimming |
| `page`     | integer | `1`     | 1–20                                          |
| `pageSize` | integer | `10`    | 1–25                                          |

```bash
curl "$API/usda/foods?query=cheerios&pageSize=1" -H "Authorization: Bearer $TOKEN"
```

**200 OK**

```json
{
  "success": true,
  "data": [
    {
      "fdcId": 2517161,
      "dataType": "BRANDED",
      "foodName": "Cheerios Cereal",
      "brandName": "Cheerios",
      "categoryName": "Processed Cereal Products",
      "servingSize": "20.000",
      "servingSizeUnit": "g",
      "householdServing": "3/4 cup (20g)",
      "foodId": null
    }
  ],
  "meta": { "page": 1, "pageSize": 1, "totalItems": 20, "totalPages": 20 }
}
```

| Field          | Description                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------- |
| `fdcId`        | FoodData Central id. Pass it to `POST /pantries/:pantryId/foods`                                   |
| `dataType`     | `BRANDED` (packaged product) or `FOUNDATION` / `SR_LEGACY` (generic food, no brand)                |
| `brandName`    | `brandName`, or `brandOwner` when that's empty; `null` if neither                                  |
| `categoryName` | USDA category, normalized the same way as on import; `null` if missing or not a real category name |
| `servingSize`  | Decimal string and normalized unit name (`GRM` → `g`), both `null` if USDA has no usable serving   |
| `foodId`       | Set when this USDA food is already in our database, so adding it won't call USDA. Otherwise `null` |

`totalItems` is capped at `20 × pageSize`, because only 20 pages can be requested.

| Status | Code                   | When                                                                       |
| ------ | ---------------------- | -------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`     | `query` missing, shorter than 2 or longer than 100 characters; bad paging  |
| 401    | `UNAUTHORIZED`         | Missing/invalid token                                                      |
| 429    | `TOO_MANY_REQUESTS`    | More than 30 searches in a minute                                          |
| 502    | `USDA_UNAVAILABLE`     | FDC timed out, was unreachable, rate-limited the key, or returned an error |
| 503    | `USDA_IMPORT_DISABLED` | `FDC_API_KEY` isn't set (and Branded Foods isn't loaded)                   |

With only generic foods loaded, a USDA failure is reported only when no generic food matches; otherwise the generic matches are returned on their own.

#### `GET /usda/foods/barcode/:code`

Finds USDA branded foods by the barcode on the package. Barcodes are stored as 14-digit GTINs, and the lookup also tries the forms a code may be stored in: UPC-A (12 digits), EAN-13, GTIN-14, UPC-E (8 digits, also expanded to UPC-A) and EAN-8. Usually returns one product; an empty list means USDA doesn't have it. Uses the local copy when loaded, otherwise the live FDC search.

- **Authentication:** Bearer. **Authorization:** any user. **Rate limit:** shared with `GET /usda/foods` (30 per minute).
- **Path params:** `code`: 6–14 digits.

```bash
curl $API/usda/foods/barcode/016000275263 -H "Authorization: Bearer $TOKEN"
```

**200 OK:** `{ "success": true, "data": [<same objects as GET /usda/foods>] }`

| Status    | Code                                        | When                                                        |
| --------- | ------------------------------------------- | ----------------------------------------------------------- |
| 400       | `VALIDATION_ERROR`                          | `code must be 6-14 digits`                                  |
| 401       | `UNAUTHORIZED`                              | Missing/invalid token                                       |
| 429       | `TOO_MANY_REQUESTS`                         | Over the search rate limit                                  |
| 502 / 503 | `USDA_UNAVAILABLE` / `USDA_IMPORT_DISABLED` | Only without Branded Foods in the local copy, as for search |

---

### Receipts

#### `POST /receipts/match`

Suggests foods for receipt lines. The app reads the receipt **on the device** (Tesseract.js OCR) and sends only the item lines; images never reach the API. For each line, candidates come in this order:

1. **remembered:** foods this line was confirmed as with [`POST /pantries/:pantryId/foods/bulk`](#post-pantriespantryidfoodsbulk): your own choices first (newest first), then USDA foods other users chose (most popular first). Other users' custom foods are never suggested.
2. **barcode:** a UPC printed on the line (`code`), also tried with a check digit added, since some receipts (e.g. Walmart) leave it off.
3. **catalog** and **search:** foods already in the database, and the local USDA copy, ranked together by the share of the line's words they contain. Ties go to **Foundation Foods first**, then SR Legacy, then branded and custom foods, and then to catalog foods (already imported). So `BANANAS` suggests Foundation bananas even if SR Legacy bananas were imported before.

Before searching, common receipt abbreviations are expanded (`GV WHL MLK GAL` → `great value whole milk`, `KRO 2% RF MLK HG` → `kroger 2% reduced fat milk`), and sizes, prices, tax flags and item codes are dropped. The same product in different package sizes is listed once. At most 5 candidates per line.

- **Authentication:** Bearer. **Authorization:** any user. **Rate limit:** 20 requests per minute per client IP.
- **Body:** `{ "lines": [{ "text": string (1–200), "code"?: "6–14 digits" }] }`, 1–80 lines.

```bash
curl -X POST $API/receipts/match -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"lines":[{"text":"GV WHL MLK GAL 3.48 F"},{"text":"007874235186 GV WHL MLK","code":"007874235186"}]}'
```

**200 OK** (one result per line, in order)

```json
{
  "success": true,
  "data": [
    {
      "text": "GV WHL MLK GAL 3.48 F",
      "expanded": "great value whole milk",
      "candidates": [
        {
          "foodId": null,
          "fdcId": 2676443,
          "sourceType": "USDA_BRANDED",
          "foodName": "WHOLE MILK",
          "brandName": "GREAT VALUE",
          "categoryName": "Milk",
          "servingSize": "240.000",
          "servingSizeUnit": "ml",
          "reason": "search"
        }
      ]
    }
  ]
}
```

Add a candidate with its `foodId`, or with its `fdcId` when `foodId` is `null` (not imported yet). Without the local USDA copy, only remembered and catalog candidates are returned.

| Status | Code                | When                                                       |
| ------ | ------------------- | ---------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`  | No lines, more than 80, empty or too-long text, bad `code` |
| 401    | `UNAUTHORIZED`      | Missing/invalid token                                      |
| 429    | `TOO_MANY_REQUESTS` | More than 20 requests in a minute                          |

---

## 13. Error handling

Every error, including unknown routes, malformed JSON and rate-limit rejections, comes back in the same format:

```json
{
  "success": false,
  "error": {
    "statusCode": 400,
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "field": "email", "messages": ["email must be a valid email address"] },
      { "field": "role", "messages": ["property role should not exist"] }
    ],
    "path": "/auth/register",
    "timestamp": "2026-10-25T10:12:45.324Z",
    "requestId": "df041788-e685-44e6-9823-e3aabb5a10da"
  }
}
```

- `details` appears only on validation errors. Every invalid field is reported, not just the first.
- `requestId` matches the `X-Request-Id` response header and the request's log line.

| Status | `code`                        | Meaning                                                                                                                                                                  |
| ------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR`            | Body, query or path parameter failed validation, or contained unknown fields                                                                                             |
| 400    | `BAD_REQUEST`                 | Malformed JSON body                                                                                                                                                      |
| 401    | `UNAUTHORIZED`                | Missing, invalid or expired token, or wrong credentials                                                                                                                  |
| 403    | `FORBIDDEN`                   | Authenticated, but the caller's pantry role doesn't allow this action                                                                                                    |
| 404    | `NOT_FOUND`                   | Resource doesn't exist **or isn't accessible to the caller**                                                                                                             |
| 409    | `CONFLICT`                    | Duplicate (email, pantry food, pending invite) or invalid state change                                                                                                   |
| 409    | `UNIQUE_CONSTRAINT_VIOLATION` | Database unique or composite key violation that slipped past service checks                                                                                              |
| 400    | `CHECK_CONSTRAINT_VIOLATION`  | A database CHECK constraint failed (e.g. `serving_size.amount > 0`, or a food without its subtype row) on a write that got past API validation. Row data is never echoed |
| 409    | `FOREIGN_KEY_VIOLATION`       | Database foreign-key violation (missing parent, or row still referenced)                                                                                                 |
| 413    | `PAYLOAD_TOO_LARGE`           | Request body over 100 kB                                                                                                                                                 |
| 429    | `TOO_MANY_REQUESTS`           | Auth rate limit exceeded (see `Retry-After`)                                                                                                                             |
| 422    | `UNSUPPORTED_USDA_FOOD`       | `fdcId` refers to an FDC food that isn't Branded, Foundation or SR Legacy                                                                                                |
| 500    | `INTERNAL_SERVER_ERROR`       | Unexpected error. The message is always generic.                                                                                                                         |
| 502    | `USDA_UNAVAILABLE`            | USDA FoodData Central failed, timed out or rate-limited the import                                                                                                       |
| 503    | `USDA_IMPORT_DISABLED`        | A USDA search or import was needed but `FDC_API_KEY` isn't set                                                                                                           |
| 503    | `DATABASE_UNAVAILABLE`        | `/health` can't reach the database                                                                                                                                       |

**Production safety:** unexpected errors are logged in full on the server, with the stack trace and request ID. Clients only see `An unexpected error occurred`, never stack traces, SQL or connection details. The only 5xx errors that carry a specific message are the ones the API raises on purpose with an explicit `code` (`DATABASE_UNAVAILABLE`, `USDA_UNAVAILABLE`, `USDA_IMPORT_DISABLED`).

**Logging:** `nestjs-pino` writes one JSON line per request with the request ID, method, URL, status and response time. Logs are pretty-printed when `NODE_ENV=development`. Authorization headers, cookies and any `password`, `passwordHash` or `accessToken` fields are redacted, and request bodies are never logged.

---

## 14. Testing

```bash
cd apps/api
pnpm test            # unit tests (no database needed)
pnpm test:cov        # unit tests + coverage report in coverage/
pnpm db:up           # e2e tests need PostgreSQL
pnpm test:e2e        # end-to-end tests against digital_pantry_test

# quality gates
pnpm format:check    # Prettier
pnpm lint            # ESLint (type-aware), zero warnings allowed
pnpm check-types     # tsc --noEmit (src, test, prisma)

# or for the whole monorepo, from the root
pnpm lint && pnpm check-types && pnpm build && pnpm test && pnpm test:e2e
```

How the e2e suite works:

- `test/setup/global-setup.ts` loads `.env.test` and runs `prisma migrate deploy` against the test database.
- Each suite truncates every table and re-seeds the catalog.
- **Safety guard:** the suite refuses to run unless the database name ends with `_test`. It also loads `.env.test` over your shell environment, so a `DATABASE_URL` pointing at the dev database is never used.

| Suite                                                                    | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/auth/password.service.spec.ts`                                      | argon2id hashing (format, parameters, salt), verification, malformed hashes, rehash detection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/auth/auth.service.spec.ts`                                          | Registration transaction (same UUID), duplicate email, P2002 race, login success/failure, timing protection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `src/auth/jwt-auth.guard.spec.ts`                                        | Public routes, missing, invalid, expired and deleted-user tokens, bearer parsing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/catalog/foods/dto/food.dto.spec.ts`                                 | Food mappers, including null optional fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/pantries/pantry-access.service.spec.ts`                             | Ownership and membership checks (404 vs 403)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/common/**/*.spec.ts`, `src/config/*.spec.ts`                        | Decimal validation, error mapping (Prisma P2002/P2003/P2025, CHECK violations), response format, env validation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `test/auth.e2e-spec.ts`                                                  | Register, login, duplicate email, weak passwords, unknown fields, JWT forgery/expiry/audience, `/users/me`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `test/google-auth.e2e-spec.ts`                                           | Sign in with Google (fake token verifier): account creation, signing in by Google user id, LINK_REQUIRED instead of linking by email, linking with the password (wrong password, bad or access tokens as link tokens), linking while signed in (email mismatch, account in use, idempotent), disconnecting, Google-only accounts adding a password, nonce/unverified/disabled                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/auth/google/google-id-token.verifier.spec.ts`                       | ID-token verification with a real RSA key: signature, audience, issuer, expiry, key id, algorithm, nonce, verified email, key caching, Google unreachable; names from the Google profile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `test/pantries.e2e-spec.ts`                                              | Create/list/get/update/delete, pagination, search, role filter, 403 vs 404, cascade on delete                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `test/members-invites.e2e-spec.ts`                                       | Invite, accept, decline, revoke, re-invite (composite key), member listing, removal, leaving                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `test/pantry-foods.e2e-spec.ts`                                          | Add, list, sort, filter, update, consume (including concurrent requests), delete, decimal validation, composite key                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `test/catalog.e2e-spec.ts`                                               | USDA foods, brands, nutrients, units: lookups, search, filters, sorting, pagination, 404/400                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `test/user-foods.e2e-spec.ts`                                            | Create/update/delete user-defined foods, validation, visibility (creator, shared pantries, outsiders), 403 vs 404, in-use 409, filters                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `test/usda-local-copy.e2e-spec.ts`                                       | Pantry lookup by barcode (barcode forms, via stored barcode or the local copy, other pantries, access), Foundation-first ranking (search and receipts, over SR Legacy, branded and catalog foods), Foundation / SR Legacy loading (duplicates, QC materials, unknown units, portion choice, food groups), reloading one dataset without touching others, produce ranking and singular/plural, importing a generic food with per-serving nutrients without USDA, produce on receipts; bulk loader (newest version per barcode, discontinued/non-US/blank skipped, 1:0..1 rows, reload), local search (every word, typos, paging), barcodes (UPC-A/EAN-13/GTIN-14/UPC-E), import from the copy without an FDC key, receipt matching (abbreviations, printed UPC without check digit, catalog, remembered lines and their privacy), bulk add (summing, adding to existing, validation, overflow, access) |
| `src/catalog/products/gtin.spec.ts`, `src/receipts/receipt-text.spec.ts` | Check digits, GTIN padding, UPC-E expansion; receipt line keys and abbreviation expansion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `test/usda-search.e2e-spec.ts`                                           | `GET /usda/foods`: mapping, local `foodId` marking, caching, validation, 502/503, 30-per-minute rate limit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `test/usda-generic-only.e2e-spec.ts`                                     | Only Foundation / SR Legacy loaded: generic foods first then live branded results, paging without gaps or repeats, generic results when USDA is down, live barcode lookup, receipts matched locally without USDA calls                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `test/categories-notes.e2e-spec.ts`                                      | Category lookups, `categoryId` on foods (create, change, clear, filter, unknown id), pantry notes (add, edit, clear, length limits, database CHECK)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/catalog/categories/*.spec.ts`                                       | USDA category-name normalization (dash and spacing variants, junk values)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `test/usda-import.e2e-spec.ts`                                           | Add by `fdcId`: local lookup first, import from (fake) FDC, reuse of brand/unit/nutrient rows, no second USDA call, concurrent imports, 404/422/502, access checked before USDA                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/catalog/foods/usda/*.spec.ts`                                       | FDC → schema mapping on a real FDC response (per-serving conversion, unit normalization, edge cases); FDC client (API key header, 404, 429/5xx, timeouts, missing key)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `test/database-constraints.e2e-spec.ts`                                  | Composite PKs, unique keys, FK violations, RESTRICT/NO ACTION/CASCADE, quantity, food subtypes (no nullable columns, one subtype per food, type match, delete triggers), serving size and brand tables, one serving size per food, user-deletion cascade, decimal precision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `test/rate-limit.e2e-spec.ts`                                            | 429 after too many login attempts, `Retry-After`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `test/health.e2e-spec.ts`                                                | Health, 404 format, request IDs, malformed JSON, CORS, security headers, OpenAPI document                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Current results: **158 unit tests (17 suites) and 203 e2e tests (14 suites), all passing.** The e2e suite replaces the FDC client with an in-memory fake, so tests never call USDA. The local-copy tests load [`test/fixtures/fdc-bulk-sample`](test/fixtures/fdc-bulk-sample), a 14-row sample in USDA's CSV format, plus [`fdc-foundation-sample`](test/fixtures/fdc-foundation-sample) and [`fdc-sr-legacy-sample`](test/fixtures/fdc-sr-legacy-sample).

---

## 15. Swagger documentation

With `SWAGGER_ENABLED=true` (the default):

- **Swagger UI:** <http://localhost:4000/docs>
- **OpenAPI JSON:** <http://localhost:4000/docs-json>

Every endpoint is documented with its success response, error responses and request DTO. To call protected endpoints from the UI, click **Authorize**, paste the `accessToken` from `/auth/login` (without `Bearer `), and the UI will remember it.

---

## 16. Deployment notes

1. **Build:** run `pnpm install --frozen-lockfile` (this also runs `prisma generate`), then `pnpm turbo run build --filter=api`. The output goes to `apps/api/dist`.
2. **Migrate** before starting new code: `pnpm --filter api db:migrate:deploy`. Never use `migrate dev` or `db:reset` in production.
3. **Run:** `NODE_ENV=production node apps/api/dist/main.js`. The process handles `SIGTERM` gracefully and closes the database pool.
4. **Required settings:** set `NODE_ENV=production`, `DATABASE_URL`, and a unique random `JWT_SECRET` of 32+ characters (the placeholder is rejected). Set `CORS_ORIGINS` to your real frontend origins.
5. **Behind a load balancer or proxy:** set `TRUST_PROXY=true` so rate limiting and logs see the real client IP. Terminate TLS at the proxy. Helmet always sends `Strict-Transport-Security`, and in production its CSP also adds `upgrade-insecure-requests`.
6. **Rate limits** are stored in the database, so any number of instances share them. Set the same `WEB_API_SECRET` here and in the web app. (`@nestjs/throttler` was replaced because it is CommonJS and `require()`s NestJS 12's ES modules, which Vercel's function loader refuses.)
7. **Swagger:** consider `SWAGGER_ENABLED=false` on public deployments.
8. **Health checks:** point liveness/readiness probes at `GET /health`. It returns `503` when the database is unreachable.
9. **Secret rotation:** changing `JWT_SECRET` invalidates every issued token immediately, so all users must log in again.
10. **Logs** are JSON on stdout, ready for any log collector. Use `LOG_LEVEL` to control how much is written.
11. **Database:** use PostgreSQL 13 or newer, since `gen_random_uuid()` is built in from 13. Development and tests run on 18. Back it up regularly. The `CHECK` constraint and foreign keys protect data integrity even outside the API.
12. **Local USDA copy:** run `pnpm --filter api db:load-usda <zip>` after migrating (about 500 MB with all three datasets), and again after each USDA release. Load all three (Branded, Foundation, SR Legacy) where space allows. On a small database (e.g. a 0.5 GB free tier), load only Foundation and SR Legacy (about 55 MB): branded products and barcodes then come from the live USDA API (see [Loading the USDA data](#loading-the-usda-data)). Without the copy the API still works, using the live USDA API for search.
13. **USDA FoodData Central:** set `FDC_API_KEY` to your own [api.data.gov key](https://fdc.nal.usda.gov/api-key-signup). `DEMO_KEY` is limited to about 30 requests per hour per IP and will return `502 USDA_UNAVAILABLE` once exhausted. Regular keys allow about 1,000 requests per hour, and each `fdcId` is fetched only once because later requests use the imported food.
