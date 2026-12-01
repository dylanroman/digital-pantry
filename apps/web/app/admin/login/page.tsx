import { Alert } from "@repo/ui/alert";
import { Card, CardContent, CardDescription, CardHeader } from "@repo/ui/card";
import { Clock } from "lucide-react";

import { AdminLoginForm } from "@/components/admin/admin-login-form";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  const { expired } = await searchParams;
  return (
    <Card className="mx-auto w-full max-w-md sm:mt-16">
      <CardHeader className="p-6 pb-2">
        <h1 className="font-display text-2xl font-semibold">Admin</h1>
        <CardDescription>Log in with your admin account.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 p-6 pt-4">
        {expired ? (
          <Alert>
            <Clock aria-hidden="true" />
            <p>Your admin session ended. Please log in again.</p>
          </Alert>
        ) : null}
        <AdminLoginForm />
      </CardContent>
    </Card>
  );
}
