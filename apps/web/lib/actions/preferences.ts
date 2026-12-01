"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import {
  PANTRY_VIEW_COOKIE,
  THEME_COOKIE,
  toPantryView,
  toTheme,
  type PantryView,
  type Theme,
} from "../preferences/preferences";

// Set by the server because Safari deletes cookies set by scripts after a week.
async function remember(name: string, value: string) {
  (await cookies()).set(name, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
}

export async function setTheme(theme: Theme): Promise<void> {
  await remember(THEME_COOKIE, toTheme(theme));
  // Every page, with the browser bar's color.
  revalidatePath("/", "layout");
}

export async function setPantryView(view: PantryView): Promise<void> {
  await remember(PANTRY_VIEW_COOKIE, toPantryView(view));
}
