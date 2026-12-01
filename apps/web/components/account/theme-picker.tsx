"use client";

import { cn } from "@repo/ui/lib/utils";
import { Monitor, Moon, Sun } from "lucide-react";

import { usePreference } from "@/hooks/use-preference";
import { setTheme } from "@/lib/actions/preferences";
import type { Theme } from "@/lib/preferences/preferences";

const OPTIONS = [
  { value: "system", label: "Device", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
] as const;

/** The page has the new theme before the server has saved it. */
function applyTheme(theme: Theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function ThemePicker({ saved }: { saved: Theme }) {
  const [theme, choose] = usePreference(saved, setTheme, applyTheme);
  return (
    <fieldset>
      <legend className="sr-only">Theme</legend>
      <div className="grid max-w-md grid-cols-3 gap-2 sm:gap-3">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <label
            key={value}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-2 rounded-md border px-3 py-4 text-sm font-medium transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              theme === value
                ? "border-primary bg-primary-soft text-primary-soft-foreground"
                : "border-input hover:bg-muted",
            )}
          >
            <input
              type="radio"
              name="theme"
              value={value}
              className="sr-only"
              checked={theme === value}
              onChange={() => choose(value)}
            />
            <Icon className="size-5" aria-hidden="true" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
