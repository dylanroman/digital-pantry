/**
 * Installing the site as an app. Chrome, Edge and other Chromium browsers fire
 * `beforeinstallprompt` once, possibly long before anything shows an install
 * button, so it's kept here until then. Safari and Firefox have no such event.
 * Browser-only.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** `prompt`: can ask now. `manual`: the person uses a browser menu. */
export type InstallState = "installed" | "prompt" | "manual";

let promptEvent: BeforeInstallPromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Starts keeping the prompt; returns a function that stops. */
export function watchInstall(): () => void {
  const onPrompt = (event: Event) => {
    // Keep it for the Install button instead of Chrome's own banner.
    event.preventDefault();
    promptEvent = event as BeforeInstallPromptEvent;
    justInstalled = false;
    notify();
  };
  const onInstalled = () => {
    promptEvent = null;
    justInstalled = true;
    notify();
  };
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** iPads report themselves as Macs, but Macs have no touch screen. */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return (
    /iPad|iPhone|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  );
}

export type Device = "iphone" | "android" | "computer";

export function deviceOf(userAgent: string, maxTouchPoints: number): Device {
  if (isIos(userAgent, maxTouchPoints)) return "iphone";
  return /Android/.test(userAgent) ? "android" : "computer";
}

export function getDevice(): Device {
  return deviceOf(navigator.userAgent, navigator.maxTouchPoints);
}

/** Opened from the home screen (or dock), not in a browser. */
export function isRunningAsApp(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

export function getInstallState(): InstallState {
  if (justInstalled || isRunningAsApp()) return "installed";
  return promptEvent ? "prompt" : "manual";
}

/** Shows the browser's install prompt. It works once per event. */
export async function promptInstall(): Promise<void> {
  const event = promptEvent;
  if (!event) return;
  promptEvent = null;
  try {
    await event.prompt();
    await event.userChoice;
  } finally {
    notify();
  }
}
