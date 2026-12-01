"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

export { toast } from "sonner";

export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="system"
      position="top-center"
      richColors
      closeButton
      toastOptions={{
        classNames: { toast: "font-sans rounded-md! shadow-overlay!" },
      }}
      {...props}
    />
  );
}
