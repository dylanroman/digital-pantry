import { Toaster } from "@repo/ui/toaster";
import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import type { ReactNode } from "react";

import { InstallWatcher } from "@/components/install/install-watcher";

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

export const viewport: Viewport = { themeColor: "#faf7f2" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <body className="min-h-dvh">
        {children}
        <Toaster />
        <InstallWatcher />
      </body>
    </html>
  );
}
