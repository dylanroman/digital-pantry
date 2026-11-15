/**
 * Scans retail barcodes (UPC-A, UPC-E, EAN-13, EAN-8) with ZXing, from the
 * camera or a photo. Browser-only: import it from client components.
 */
import type { IScannerControls } from "@zxing/browser";

async function createReader() {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] =
    await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
  const hints = new Map<number, unknown>([
    [
      DecodeHintType.POSSIBLE_FORMATS,
      [
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
      ],
    ],
    [DecodeHintType.TRY_HARDER, true],
  ]);
  return new BrowserMultiFormatReader(hints);
}

/** Camera access needs a secure context (HTTPS or localhost). */
export function canUseCamera(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    typeof navigator.mediaDevices?.getUserMedia === "function"
  );
}

/**
 * Streams the back camera into `video` and calls `onCode` with each barcode
 * read. Call `stop()` on the result to release the camera.
 */
export async function scanFromCamera(
  video: HTMLVideoElement,
  onCode: (code: string) => void,
): Promise<IScannerControls> {
  const reader = await createReader();
  return reader.decodeFromConstraints(
    { audio: false, video: { facingMode: { ideal: "environment" } } },
    video,
    (result) => {
      if (result) onCode(result.getText());
    },
  );
}

/** Reads a barcode from a photo; null if none was found. */
export async function scanFromImage(file: Blob): Promise<string | null> {
  const reader = await createReader();
  const url = URL.createObjectURL(file);
  try {
    const result = await reader.decodeFromImageUrl(url);
    return result.getText();
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
