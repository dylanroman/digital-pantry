"use client";

import { Input } from "@repo/ui/input";
import { Eye, EyeOff } from "lucide-react";
import { type ComponentProps, useEffect, useRef, useState } from "react";

type PasswordInputProps = Omit<
  ComponentProps<typeof Input>,
  "type" | "ref" | "className"
> & {
  /** What the button shows and hides, in lower case. */
  label?: string;
};

/** A password field with a button to show what's typed. */
export function PasswordInput({
  label = "password",
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const Icon = visible ? EyeOff : Eye;

  // Hide it again on submit, so it isn't left on screen or saved by the
  // browser as ordinary text.
  useEffect(() => {
    const form = inputRef.current?.form;
    const hide = () => setVisible(false);
    form?.addEventListener("submit", hide);
    return () => form?.removeEventListener("submit", hide);
  }, []);

  return (
    <div className="relative">
      <Input
        {...props}
        ref={inputRef}
        type={visible ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        // Some browsers send text being spell-checked to a server.
        spellCheck={false}
        // Edge adds its own show button.
        className="pr-11 [&::-ms-reveal]:hidden"
      />
      <button
        type="button"
        aria-label={`${visible ? "Hide" : "Show"} ${label}`}
        aria-controls={props.id}
        onClick={() => setVisible(!visible)}
        // Keep the cursor (and a phone's keyboard) in the field.
        onMouseDown={(event) => event.preventDefault()}
        className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
