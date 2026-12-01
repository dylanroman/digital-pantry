import type { ReactNode } from "react";

import { AppHeader } from "@/components/app-header";
import { WelcomeDialog } from "@/components/install/welcome-dialog";
import { getCurrentUser } from "@/lib/api/server";
import { isWelcomed } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const [user, welcomed] = await Promise.all([getCurrentUser(), isWelcomed()]);
  return (
    <>
      <AppHeader
        name={`${user.firstName} ${user.lastName}`}
        email={user.email}
      />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>
      {welcomed ? null : <WelcomeDialog firstName={user.firstName} />}
    </>
  );
}
