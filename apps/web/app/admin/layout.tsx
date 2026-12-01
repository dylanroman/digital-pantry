import type { Metadata } from "next";
import type { ReactNode } from "react";

/**
 * The admin page. Nothing links here: admins type the address. That only
 * keeps it out of the way; the admin login is what protects it.
 */
export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {children}
    </main>
  );
}
