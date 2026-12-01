import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { THEME_COLORS, toPantryView, toTheme } from "./preferences";

describe("preferences", () => {
  it("keeps valid choices", () => {
    expect(toTheme("dark")).toBe("dark");
    expect(toTheme("light")).toBe("light");
    expect(toPantryView("list")).toBe("list");
  });

  it("uses the default for anything else", () => {
    for (const value of [undefined, "", "DARK", "toString", 3, null, {}]) {
      expect(toTheme(value)).toBe("system");
      expect(toPantryView(value)).toBe("grid");
    }
  });

  it("uses the same background colors as the stylesheet", () => {
    const css = readFileSync(
      new URL(
        "../../../../packages/ui/src/styles/globals.css",
        import.meta.url,
      ),
      "utf8",
    );
    expect(css).toContain(
      `--color-background: light-dark(${THEME_COLORS.light}, ${THEME_COLORS.dark});`,
    );
  });
});
