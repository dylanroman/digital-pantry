import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/card";
import type { Metadata } from "next";

import { LogoutEverywhere } from "@/components/account/logout-everywhere";
import { ProfileForm } from "@/components/account/profile-form";
import { SignInMethods } from "@/components/account/sign-in-methods";
import { ThemePicker } from "@/components/account/theme-picker";
import { GoogleNotice } from "@/components/auth/google-notice";
import { InstallGuide } from "@/components/install/install-guide";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser, serverGet } from "@/lib/api/server";
import type { SignInMethods as Methods } from "@/lib/api/types";
import { isGoogleSignInEnabled } from "@/lib/auth/google";
import { getTheme } from "@/lib/preferences/server";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string }>;
}) {
  const [{ google }, user, { data: methods }, theme] = await Promise.all([
    searchParams,
    getCurrentUser(),
    serverGet<Methods>("/auth/sign-in-methods"),
    getTheme(),
  ]);
  return (
    <>
      <PageHeader
        title="Account"
        description="Your profile and sign-in details."
      />
      <div className="grid max-w-3xl gap-6">
        <GoogleNotice reason={google} />
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl">Profile</CardTitle>
            <CardDescription>
              Members of your pantries see your name.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm firstName={user.firstName} lastName={user.lastName} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl">Appearance</CardTitle>
            <CardDescription>
              Light or dark, or the same as your device. Remembered in this
              browser.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ThemePicker saved={theme} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl">Sign-in</CardTitle>
            <CardDescription>
              Your email can&apos;t be changed yet.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Email</dt>
                <dd className="mt-1 font-medium break-all">{user.email}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Member since</dt>
                <dd className="mt-1 font-medium">
                  {new Date(user.createdAt).toLocaleDateString("en-US", {
                    dateStyle: "long",
                  })}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl">
              Sign-in methods
            </CardTitle>
            <CardDescription>How you log in to Digital Pantry.</CardDescription>
          </CardHeader>
          <CardContent>
            <SignInMethods
              methods={methods}
              googleEnabled={methods.googleAvailable && isGoogleSignInEnabled()}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl">Devices</CardTitle>
            <CardDescription>
              Lost a device, or logged in on one that isn&apos;t yours? Log out
              on all of them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LogoutEverywhere />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl">
              Get the phone app
            </CardTitle>
            <CardDescription>
              Open Digital Pantry from your home screen. It&apos;s free, and you
              don&apos;t need an app store.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InstallGuide />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
