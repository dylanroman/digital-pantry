"use client";

import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { CircleAlert, Loader2 } from "lucide-react";
import { useActionState } from "react";

import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { adminLogin, type AdminLoginState } from "@/lib/actions/admin";

const INITIAL: AdminLoginState = { email: "" };

export function AdminLoginForm() {
  const [state, action, pending] = useActionState(adminLogin, INITIAL);
  return (
    <form action={action} noValidate className="space-y-5" key={state.email}>
      {state.error ? (
        <Alert variant="error">
          <CircleAlert aria-hidden="true" />
          <p>{state.error}</p>
        </Alert>
      ) : null}
      <FormField id="admin-email" label="Email">
        <Input
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={state.email}
          maxLength={254}
          required
        />
      </FormField>
      <FormField id="admin-password" label="Password">
        <PasswordInput
          name="password"
          autoComplete="current-password"
          maxLength={128}
          required
        />
      </FormField>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : null}
        Log in
      </Button>
    </form>
  );
}
