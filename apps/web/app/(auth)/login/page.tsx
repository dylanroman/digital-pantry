import { Alert } from "@repo/ui/alert";
import { Card, CardContent, CardDescription, CardHeader } from "@repo/ui/card";
import { Clock } from "lucide-react";
import type { Metadata } from "next";

import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; expired?: string }>;
}) {
  const { next, expired } = await searchParams;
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
        <AuthForm mode="login" next={next} />
      </CardContent>
    </Card>
  );
}
