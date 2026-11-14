import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/card";
import type { Metadata } from "next";

import { ProfileForm } from "@/components/account/profile-form";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/api/server";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await getCurrentUser();
  return (
    <>
      <PageHeader
        title="Account"
        description="Your profile and sign-in details."
      />
      <div className="grid max-w-3xl gap-6">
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
      </div>
    </>
  );
}
