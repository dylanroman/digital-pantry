"use client";

import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { useState } from "react";

import { GoogleButton } from "@/components/auth/google-button";
import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import type { FieldErrors } from "@/lib/action-result";
import { disconnectGoogle, setAccountPassword } from "@/lib/actions/google";
import type { SignInMethods as Methods } from "@/lib/api/types";
import { PASSWORD_HINT } from "@/components/auth/auth-form";

/** Password and Google sign-in for the Account page. */
export function SignInMethods({
  methods,
  googleEnabled,
}: {
  methods: Methods;
  /** Google is configured on both the web app and the API. */
  googleEnabled: boolean;
}) {
  const { pending, run } = useAction();

  return (
    <div className="divide-y divide-border">
      <section aria-labelledby="password-method" className="space-y-3 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            id="password-method"
            className="flex items-center gap-2 font-medium"
          >
            <KeyRound
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            Password
          </h3>
          {methods.password ? (
            <Badge variant="success">
              <CheckCircle2 aria-hidden="true" />
              Set
            </Badge>
          ) : (
            <Badge>Not needed</Badge>
          )}
        </div>
        {methods.password ? (
          <p className="text-sm text-muted-foreground">
            You can log in with {methods.email} and your password.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              You sign in with Google, so you don&apos;t need a password.
            </p>
            <details className="group rounded-md border border-border px-3 py-2 text-sm">
              <summary className="cursor-pointer font-medium">
                Add a password (optional)
              </summary>
              <div className="mt-3">
                <SetPasswordForm />
              </div>
            </details>
          </>
        )}
      </section>

      <section aria-labelledby="google-method" className="space-y-3 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="google-method" className="font-medium">
            Google
          </h3>
          {methods.google.linked ? (
            <Badge variant="success">
              <CheckCircle2 aria-hidden="true" />
              Connected
            </Badge>
          ) : (
            <Badge>Not connected</Badge>
          )}
        </div>
        {methods.google.linked ? (
          <>
            <p className="text-sm text-muted-foreground">
              Connected
              {methods.google.linkedAt
                ? ` on ${new Date(methods.google.linkedAt).toLocaleDateString("en-US", { dateStyle: "long" })}`
                : ""}
              . You can sign in with the Google account for {methods.email}.
            </p>
            {methods.password ? (
              <Button
                variant="outline"
                disabled={pending}
                onClick={() =>
                  run(() => disconnectGoogle(), {
                    success: "Google disconnected",
                  })
                }
              >
                {pending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : null}
                Disconnect Google
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                Google is how you sign in to this account, so it stays
                connected.
              </p>
            )}
          </>
        ) : googleEnabled ? (
          <>
            <p className="text-sm text-muted-foreground">
              Sign in with Google instead of your password. Use the Google
              account for {methods.email}.
            </p>
            <GoogleButton
              href="/auth/google/start?intent=link"
              className="w-auto"
            >
              Connect Google
            </GoogleButton>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Sign in with Google isn&apos;t set up on this server.
          </p>
        )}
      </section>
    </div>
  );
}

function SetPasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const { pending, run } = useAction();
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        setErrors({});
        run(() => setAccountPassword(password, confirm), {
          success: "Password set. You can now log in with it too.",
          onSuccess: () => {
            setPassword("");
            setConfirm("");
          },
          onError: (failure) =>
            setErrors(failure.fieldErrors ?? { password: failure.error }),
        });
      }}
    >
      <p className="text-sm text-muted-foreground">
        A password lets you log in with your email too. You can keep using
        Google either way.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="new-password"
          label="New password"
          hint={PASSWORD_HINT}
          error={errors.password}
        >
          <Input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        <FormField
          id="confirm-new-password"
          label="Confirm password"
          error={errors.confirmPassword}
        >
          <Input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </FormField>
      </div>
      <Button type="submit" disabled={pending || !password}>
        {pending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : null}
        Set password
      </Button>
    </form>
  );
}
