import { Toaster } from "@repo/ui/toaster";
import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import type { ReactNode } from "react";

import { InstallWatcher } from "@/components/install/install-watcher";
import { THEME_COLORS } from "@/lib/preferences/preferences";
import { getTheme } from "@/lib/preferences/server";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Digital Pantry", template: "%s · Digital Pantry" },
  description:
    "Share pantries with your household, track what you have, and add foods from the USDA database.",
  // The name and bar style when added to an iPhone's home screen.
  appleWebApp: { title: "Pantry", statusBarStyle: "default" },
};

export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();
  if (theme !== "system") {
    return { colorScheme: theme, themeColor: THEME_COLORS[theme] };
  }
  return {
    colorScheme: "light dark",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
      { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
    ],
  };
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const theme = await getTheme();
  return (
    <html
      lang="en"
      data-theme={theme === "system" ? undefined : theme}
      className={`${inter.variable} ${fraunces.variable}`}
    >
      <body className="min-h-dvh">
        {children}
        <Toaster theme={theme} />
        <InstallWatcher />
      </body>
    </html>
  );
}
