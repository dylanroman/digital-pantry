"use client";

import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Loader2 } from "lucide-react";
import { useState } from "react";

import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import type { FieldErrors } from "@/lib/action-result";
import { updateProfile } from "@/lib/actions/account";

export function ProfileForm({
  firstName,
  lastName,
}: {
  firstName: string;
  lastName: string;
}) {
  const [first, setFirst] = useState(firstName);
  const [last, setLast] = useState(lastName);
  const [errors, setErrors] = useState<FieldErrors>({});
  const { pending, run } = useAction();
  const unchanged = first.trim() === firstName && last.trim() === lastName;

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        setErrors({});
        run(() => updateProfile(first, last), {
          success: "Profile updated",
          onError: (failure) =>
            setErrors(failure.fieldErrors ?? { firstName: failure.error }),
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="profile-first"
          label="First name"
          error={errors.firstName}
        >
          <Input
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            autoComplete="given-name"
            maxLength={100}
            required
          />
        </FormField>
        <FormField id="profile-last" label="Last name" error={errors.lastName}>
          <Input
            value={last}
            onChange={(e) => setLast(e.target.value)}
            autoComplete="family-name"
            maxLength={100}
            required
          />
        </FormField>
      </div>
      <Button type="submit" disabled={pending || unchanged}>
        {pending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : null}
        Save profile
      </Button>
    </form>
  );
}
