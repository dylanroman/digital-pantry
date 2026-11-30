"use client";

import { Button } from "@repo/ui/button";
import { Loader2 } from "lucide-react";
import { useActionState } from "react";

import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import {
  cancelGoogleLink,
  linkGoogleWithPassword,
  type LinkGoogleState,
} from "@/lib/actions/google";

const INITIAL: LinkGoogleState = { status: "idle" };

export function LinkGoogleForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(
    linkGoogleWithPassword,
    INITIAL,
  );
  return (
    <div className="space-y-4">
      <form action={action} noValidate className="space-y-5">
        {/* Lets password managers fill the right account. */}
        <input
          type="email"
          name="username"
          autoComplete="username"
          value={email}
          readOnly
          hidden
        />
        <FormField
          id="link-password"
          label="Password"
          error={state.status === "error" ? state.message : undefined}
        >
          <PasswordInput
            name="password"
            autoComplete="current-password"
            autoFocus
            required
          />
        </FormField>
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          Link Google and log in
        </Button>
      </form>
      <form action={cancelGoogleLink}>
        <Button type="submit" variant="ghost" className="w-full">
          Use a different account
        </Button>
      </form>
    </div>
  );
}
