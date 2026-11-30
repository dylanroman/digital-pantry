"use client";

import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { CircleAlert, Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { login, signup, type AuthFormState } from "@/lib/actions/auth";
import { LOGIN_PATH, SIGNUP_PATH } from "@/lib/auth/routes";

const INITIAL_STATE: AuthFormState = { status: "idle" };

export const PASSWORD_HINT =
  "12–128 characters, with an uppercase letter, a lowercase letter, a number, and a symbol.";

export function AuthForm({
  mode,
  next,
}: {
  mode: "login" | "signup";
  next?: string;
}) {
  const isSignup = mode === "signup";
  const [state, formAction, isPending] = useActionState(
    isSignup ? signup : login,
    INITIAL_STATE,
  );

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const values =
    state.status === "error"
      ? state.values
      : { email: "", firstName: "", lastName: "" };
  // Remount the inputs after each failed attempt so they show the kept values.
  const formKey = state.status === "error" ? JSON.stringify(values) : "initial";

  return (
    <form action={formAction} noValidate className="space-y-5" key={formKey}>
      {state.status === "error" ? (
        <Alert variant="error">
          <CircleAlert aria-hidden="true" />
          <p>{state.message}</p>
        </Alert>
      ) : null}

      {next ? <input type="hidden" name="next" value={next} /> : null}

      {isSignup ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="firstName"
            label="First name"
            error={errors?.firstName}
          >
            <Input
              name="firstName"
              autoComplete="given-name"
              defaultValue={values.firstName}
              maxLength={100}
              required
            />
          </FormField>
          <FormField id="lastName" label="Last name" error={errors?.lastName}>
            <Input
              name="lastName"
              autoComplete="family-name"
              defaultValue={values.lastName}
              maxLength={100}
              required
            />
          </FormField>
        </div>
      ) : null}

      <FormField id="email" label="Email" error={errors?.email}>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={values.email}
          maxLength={254}
          required
        />
      </FormField>

      <FormField
        id="password"
        label="Password"
        hint={isSignup ? PASSWORD_HINT : undefined}
        error={errors?.password}
      >
        <PasswordInput
          name="password"
          autoComplete={isSignup ? "new-password" : "current-password"}
          maxLength={128}
          required
        />
      </FormField>

      {isSignup ? (
        <FormField
          id="confirmPassword"
          label="Confirm password"
          error={errors?.confirmPassword}
        >
          <PasswordInput
            name="confirmPassword"
            label="confirm password"
            autoComplete="new-password"
            required
          />
        </FormField>
      ) : null}

      <Button type="submit" size="lg" className="w-full" disabled={isPending}>
        {isPending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : null}
        {isSignup ? "Create account" : "Log in"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        {isSignup ? "Already have an account? " : "New to Digital Pantry? "}
        <Link
          href={
            next
              ? `${isSignup ? LOGIN_PATH : SIGNUP_PATH}?next=${encodeURIComponent(next)}`
              : isSignup
                ? LOGIN_PATH
                : SIGNUP_PATH
          }
          className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {isSignup ? "Log in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
