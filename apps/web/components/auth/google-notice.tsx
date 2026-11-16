import { Alert } from "@repo/ui/alert";
import { CheckCircle2, CircleAlert } from "lucide-react";

/** Messages for the `?google=` reasons set by /auth/google/callback. */
const MESSAGES: Record<string, { text: string; tone?: "success" | "info" }> = {
  linked: {
    text: "Google is connected. You can now sign in with Google.",
    tone: "success",
  },
  cancelled: { text: "Google sign-in was cancelled.", tone: "info" },
  failed: { text: "Google sign-in didn't work. Please try again." },
  expired: {
    text: "That Google sign-in took too long. Please continue with Google again.",
  },
  disabled: { text: "Sign in with Google isn't available right now." },
  unverified: {
    text: "Your Google account's email isn't verified, so it can't be used to sign in.",
  },
  "email-mismatch": {
    text: "Connect a Google account that uses the same email as your Digital Pantry account.",
  },
  "in-use": {
    text: "That Google account is already connected to a different Digital Pantry account.",
  },
  "already-linked": {
    text: "A different Google account is already connected. Disconnect it first.",
  },
  "other-google": {
    text: "The account for this email signs in with a different Google account. Continue with that Google account instead.",
  },
  "rate-limited": {
    text: "Too many attempts. Please wait a minute and try again.",
  },
};

export function GoogleNotice({ reason }: { reason?: string }) {
  const message = reason ? MESSAGES[reason] : undefined;
  if (!message) return null;
  return (
    <Alert variant={message.tone ?? "error"}>
      {message.tone === "success" ? (
        <CheckCircle2 aria-hidden="true" />
      ) : (
        <CircleAlert aria-hidden="true" />
      )}
      <p>{message.text}</p>
    </Alert>
  );
}
