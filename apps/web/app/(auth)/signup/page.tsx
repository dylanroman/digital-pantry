import { Card, CardContent, CardDescription, CardHeader } from "@repo/ui/card";
import type { Metadata } from "next";

import { AuthForm } from "@/components/auth/auth-form";
import {
  GoogleButton,
  googleStartHref,
  OrDivider,
} from "@/components/auth/google-button";
import { GoogleNotice } from "@/components/auth/google-notice";
import { isGoogleSignInEnabled } from "@/lib/auth/google";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; google?: string }>;
}) {
  const { next, google } = await searchParams;
  return (
    <Card className="w-full max-w-md">
      <CardHeader className="p-6 pb-2">
        <h1 className="font-display text-2xl font-semibold">
          Create your account
        </h1>
        <CardDescription>
          Share pantries with your household and track what you have.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 p-6 pt-4">
        <GoogleNotice reason={google} />
        {isGoogleSignInEnabled() ? (
          <>
            <GoogleButton href={googleStartHref(next)}>
              Sign up with Google
            </GoogleButton>
            <OrDivider />
          </>
        ) : null}
        <AuthForm mode="signup" next={next} />
      </CardContent>
    </Card>
  );
}
