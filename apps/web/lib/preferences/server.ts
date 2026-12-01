import "server-only";

import { cookies } from "next/headers";

import {
  PANTRY_VIEW_COOKIE,
  THEME_COOKIE,
  toPantryView,
  toTheme,
  type PantryView,
  type Theme,
} from "./preferences";

export async function getTheme(): Promise<Theme> {
  return toTheme((await cookies()).get(THEME_COOKIE)?.value);
}

export async function getPantryView(): Promise<PantryView> {
  return toPantryView((await cookies()).get(PANTRY_VIEW_COOKIE)?.value);
}
