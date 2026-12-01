/** Choices this browser remembers, in cookies so pages start out right. */

export const THEME_COOKIE = "dp_theme";
export const PANTRY_VIEW_COOKIE = "dp_pantry_view";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const PANTRY_VIEWS = ["grid", "list"] as const;
export type PantryView = (typeof PANTRY_VIEWS)[number];

/** The first option unless `value` is one of the others. */
function oneOf<T extends string>(
  options: readonly [T, ...T[]],
  value: unknown,
): T {
  return options.find((option) => option === value) ?? options[0];
}

export const toTheme = (value: unknown): Theme => oneOf(THEMES, value);
export const toPantryView = (value: unknown): PantryView =>
  oneOf(PANTRY_VIEWS, value);

/** Browser bar colors: each theme's background in globals.css. */
export const THEME_COLORS = { light: "#faf7f2", dark: "#181512" } as const;
