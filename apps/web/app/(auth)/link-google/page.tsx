import { Card, CardContent, CardDescription, CardHeader } from "@repo/ui/card";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LinkGoogleForm } from "@/components/auth/link-google-form";
import { getPendingLink } from "@/lib/auth/google";
import { LOGIN_PATH } from "@/lib/auth/routes";

export const metadata: Metadata = { title: "Link your Google account" };

/**
 * Google sign-in found an existing account with the same email. Accounts
 * aren't linked by email alone: the user confirms the account's password.
 */
export default async function LinkGooglePage() {
  const pending = await getPendingLink();
  if (!pending) redirect(`${LOGIN_PATH}?google=expired`);

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="p-6 pb-2">
        <h1 className="font-display text-2xl font-semibold">
          Link your Google account
        </h1>
        <CardDescription>
          There&apos;s already a Digital Pantry account for{" "}
          <span className="font-medium break-all text-foreground">
            {pending.email}
          </span>
          . Enter its password to connect Google. After that, you can sign in
          either way.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-6 pt-4">
        <LinkGoogleForm email={pending.email} />
      </CardContent>
    </Card>
  );
}
