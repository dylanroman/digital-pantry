import type { SafeTemperature } from "./api/types";

/** Safe minimum internal temperatures from USDA. */
export const SAFE_TEMPERATURES: Record<SafeTemperature, string> = {
  POULTRY: "Chicken, turkey and other poultry: 165 °F (74 °C)",
  GROUND_MEAT: "Ground beef, pork, lamb and veal: 160 °F (71 °C)",
  WHOLE_MEAT:
    "Whole cuts of beef, pork, lamb and veal: 145 °F (63 °C), then rest 3 minutes",
  FISH: "Fish and shellfish: 145 °F (63 °C), or until it flakes or shells open",
  EGGS: "Eggs and egg dishes: 160 °F (71 °C), or until yolk and white are firm",
};

/** `?have=all`: only recipes with nothing to buy. */
export const HAVE_ALL = "all";

export function recipesHref(options: {
  pantry?: string;
  q?: string;
  haveAll?: boolean;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (options.pantry) params.set("pantry", options.pantry);
  if (options.q) params.set("q", options.q);
  if (options.haveAll) params.set("have", HAVE_ALL);
  if (options.page && options.page > 1) {
    params.set("page", String(options.page));
  }
  const query = params.toString();
  return query ? `/recipes?${query}` : "/recipes";
}

/** "You have all 6", "You have 5 of 6". */
export function haveText(have: number, required: number): string {
  if (required === 0 || have >= required) return "You have everything";
  return `You have ${have} of ${required}`;
}

/** "Egg, Milk and 2 more". */
export function shortList(names: string[], most: number): string {
  // Never "and 1 more": that's as long as the name.
  if (names.length <= most + 1) return names.join(", ");
  return `${names.slice(0, most).join(", ")} and ${names.length - most} more`;
}

export function ratingText(rating: {
  average: number | null;
  count: number;
}): string {
  if (rating.average === null) return "Not rated yet";
  return `${rating.average.toFixed(1)} out of 5, from ${rating.count} ${
    rating.count === 1 ? "rating" : "ratings"
  }`;
}

/** Only well-formed ids are sent to the API. */
export const isId = (value: string | undefined): value is string =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value ?? "");
