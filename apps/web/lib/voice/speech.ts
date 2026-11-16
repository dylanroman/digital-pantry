/**
 * Speech to text with the browser's built-in Web Speech API: free, no key,
 * no download. Chrome, Edge and Samsung Internet send the audio to Google to
 * transcribe; Safari uses Apple's speech service (Siri or Dictation must be
 * on). Firefox doesn't have it, so the dialog also takes typed text, and the
 * phone keyboard's microphone works there. Browser-only.
 */

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0?: { readonly transcript: string };
}
interface RecognitionEvent {
  readonly results: ArrayLike<RecognitionResult>;
}
interface RecognitionErrorEvent {
  readonly error: string;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** The microphone needs a secure context (HTTPS or localhost). */
export function isSpeechSupported(): boolean {
  return Boolean(recognitionClass()) && window.isSecureContext;
}

export interface ListenHandlers {
  /** The transcript so far; `final` once the browser is sure of it. */
  onText(text: string, final: boolean): void;
  /** Listening stopped (after a pause, `stop()`, or an error). */
  onEnd(): void;
  /** A message to show the person. */
  onError(message: string): void;
}

const ERRORS: Record<string, string> = {
  "not-allowed":
    "Microphone access is blocked. Allow it in your browser's site settings, or type instead.",
  "service-not-allowed":
    "Voice input isn't available. On iPhone and Mac, turn on Siri or Dictation, or type instead.",
  "audio-capture": "No microphone was found. Type instead.",
  network:
    "Voice input needs an internet connection in this browser. Type instead.",
  "language-not-supported":
    "Voice input doesn't support English here. Type instead.",
  "no-speech": "Didn't hear anything. Tap the microphone and try again.",
};

/**
 * Listens for one phrase (it stops after a pause). Returns a function that
 * stops listening early, keeping what was heard.
 */
export function listen(handlers: ListenHandlers): { stop(): void } {
  const Recognition = recognitionClass();
  if (!Recognition) {
    handlers.onError("Voice input isn't available in this browser.");
    handlers.onEnd();
    return { stop() {} };
  }

  const recognition = new Recognition();
  // The parser understands English.
  recognition.lang = "en-US";
  // One phrase per tap: continuous mode repeats results on Android Chrome.
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    let text = "";
    let final = true;
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      if (!result) continue;
      text += result[0]?.transcript ?? "";
      final &&= result.isFinal;
    }
    handlers.onText(text.trim(), final);
  };
  recognition.onerror = (event) => {
    // "aborted" is our own stop().
    if (event.error === "aborted") return;
    handlers.onError(
      ERRORS[event.error] ?? "Voice input stopped. Try again, or type instead.",
    );
  };
  recognition.onend = () => handlers.onEnd();

  try {
    recognition.start();
  } catch {
    handlers.onError("Voice input couldn't start. Try again.");
    handlers.onEnd();
  }
  return { stop: () => recognition.stop() };
}
