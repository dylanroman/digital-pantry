import type { ReactNode } from "react";

import { AppHeader } from "@/components/app-header";
import { getCurrentUser } from "@/lib/api/server";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <>
      <AppHeader
        name={`${user.firstName} ${user.lastName}`}
        email={user.email}
      />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>
    </>
  );
}
