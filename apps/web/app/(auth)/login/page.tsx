import { Alert } from "@repo/ui/alert";
import { Card, CardContent, CardDescription, CardHeader } from "@repo/ui/card";
import { Clock } from "lucide-react";
import type { Metadata } from "next";

import { AuthForm } from "@/components/auth/auth-form";
import {
  GoogleButton,
  googleStartHref,
  OrDivider,
} from "@/components/auth/google-button";
import { GoogleNotice } from "@/components/auth/google-notice";
import { isGoogleSignInEnabled } from "@/lib/auth/google";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; expired?: string; google?: string }>;
}) {
  const { next, expired, google } = await searchParams;
  return (
    <Card className="w-full max-w-md">
      <CardHeader className="p-6 pb-2">
        <h1 className="font-display text-2xl font-semibold">Welcome back</h1>
        <CardDescription>Log in to see your pantries.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 p-6 pt-4">
        {expired ? (
          <Alert>
            <Clock aria-hidden="true" />
            <p>Your session ended. Please log in again.</p>
          </Alert>
        ) : null}
        <GoogleNotice reason={google} />
        {isGoogleSignInEnabled() ? (
          <>
            <GoogleButton href={googleStartHref(next)} />
            <OrDivider />
          </>
        ) : null}
        <AuthForm mode="login" next={next} />
      </CardContent>
    </Card>
  );
}
