import { Card, CardContent, CardDescription, CardHeader } from "@repo/ui/card";
import type { Metadata } from "next";

import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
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
      <CardContent className="p-6 pt-4">
        <AuthForm mode="signup" next={next} />
      </CardContent>
    </Card>
  );
}
