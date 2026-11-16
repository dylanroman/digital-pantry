/**
 * Scans retail barcodes (UPC-A, UPC-E, EAN-13, EAN-8) from the camera or a
 * photo, on the device. Browser-only: import it from client components.
 *
 * Uses the browser's built-in BarcodeDetector where it exists (Chrome on
 * Android, ChromeOS, macOS), which is fast and handles small or angled
 * barcodes well. Elsewhere (Safari, Firefox) it falls back to ZXing, helped
 * along: the camera runs at high resolution, and small barcodes are found by
 * also decoding enlarged crops of the middle of the frame or photo.
 */
import type { BrowserMultiFormatReader } from "@zxing/browser";

/** The subset of the Shape Detection API we use (not in TypeScript's DOM lib). */
interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]>;
}
interface BarcodeDetectorClass {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}

const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
const RETAIL_CODE = /^\d{6,14}$/;

/** Tests can set this to exercise the ZXing path in browsers with a detector. */
declare global {
  interface Window {
    __dpDisableNativeBarcode?: boolean;
  }
}

let nativeDetector: Promise<BarcodeDetectorLike | null> | undefined;
function getNativeDetector(): Promise<BarcodeDetectorLike | null> {
  nativeDetector ??= (async () => {
    const Detector = (
      window as unknown as { BarcodeDetector?: BarcodeDetectorClass }
    ).BarcodeDetector;
    if (!Detector || window.__dpDisableNativeBarcode) return null;
    try {
      const supported = await Detector.getSupportedFormats();
      const formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
      return formats.length ? new Detector({ formats }) : null;
    } catch {
      return null;
    }
  })();
  return nativeDetector;
}

let zxingReader: Promise<BrowserMultiFormatReader> | undefined;
function getZxingReader(): Promise<BrowserMultiFormatReader> {
  zxingReader ??= (async () => {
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
      // Scans more rows and also tries the image rotated 90°.
      [DecodeHintType.TRY_HARDER, true],
    ]);
    return new BrowserMultiFormatReader(hints);
  })();
  return zxingReader;
}

function retailCode(raw: string | undefined): string | null {
  let digits = raw?.trim() ?? "";
  if (!RETAIL_CODE.test(digits)) return null;
  // A UPC-A read as EAN-13 has a leading 0; show the familiar 12 digits.
  if (digits.length === 13 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

type Source = CanvasImageSource & { width?: number; height?: number };

/** A part of the source (in source pixels), drawn at `outWidth` pixels wide. */
interface View {
  x: number;
  y: number;
  width: number;
  height: number;
  outWidth: number;
}

function draw(canvas: HTMLCanvasElement, source: Source, view: View) {
  const scale = view.outWidth / view.width;
  canvas.width = Math.max(1, Math.round(view.width * scale));
  canvas.height = Math.max(1, Math.round(view.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    source,
    view.x,
    view.y,
    view.width,
    view.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
}

function decodeView(
  reader: BrowserMultiFormatReader,
  canvas: HTMLCanvasElement,
  source: Source,
  view: View,
): string | null {
  draw(canvas, source, view);
  try {
    return retailCode(reader.decodeFromCanvas(canvas).getText());
  } catch {
    return null; // NotFound / checksum failures
  }
}

/** A centered crop covering `fw` × `fh` of the source. */
function centered(
  w: number,
  h: number,
  fw: number,
  fh: number,
  outWidth: number,
): View {
  const width = w * fw;
  const height = h * fh;
  return { x: (w - width) / 2, y: (h - height) / 2, width, height, outWidth };
}

/**
 * Views to try on a photo, cheapest and most likely first: the whole photo
 * at two sizes, then enlarged overlapping crops, so a small barcode anywhere
 * in the frame ends up big enough to read.
 */
function photoViews(w: number, h: number): View[] {
  const long = Math.max(w, h);
  const fit = (max: number) => Math.round(w * Math.min(1, max / long));
  const views: View[] = [
    { x: 0, y: 0, width: w, height: h, outWidth: fit(1600) },
    { x: 0, y: 0, width: w, height: h, outWidth: fit(2600) },
    centered(w, h, 0.6, 0.6, 1600),
  ];
  // A 3 × 3 grid of overlapping half-size crops, so a small barcode
  // anywhere in the photo fills more of the view.
  for (const fy of [0, 0.25, 0.5]) {
    for (const fx of [0, 0.25, 0.5]) {
      views.push({
        x: w * fx,
        y: h * fy,
        width: w * 0.5,
        height: h * 0.5,
        outWidth: Math.min(2000, Math.round(w * 0.5)),
      });
    }
  }
  return views;
}

/** Reads a barcode from a photo; null if none was found. */
export async function scanFromImage(file: Blob): Promise<string | null> {
  let bitmap: ImageBitmap;
  try {
    // Applies the photo's EXIF orientation.
    bitmap = await createImageBitmap(file);
  } catch {
    return null; // not an image the browser can decode (e.g. HEIC on Chrome)
  }
  try {
    const detector = await getNativeDetector();
    if (detector) {
      try {
        const found = (await detector.detect(bitmap))
          .map((barcode) => retailCode(barcode.rawValue))
          .find(Boolean);
        if (found) return found;
      } catch {
        // fall through to ZXing
      }
    }
    const reader = await getZxingReader();
    const canvas = document.createElement("canvas");
    for (const view of photoViews(bitmap.width, bitmap.height)) {
      const code = decodeView(reader, canvas, bitmap, view);
      if (code) return code;
      // Let the page repaint between attempts.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return null;
  } finally {
    bitmap.close();
  }
}

/** Camera access needs a secure context (HTTPS or localhost). */
export function canUseCamera(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    typeof navigator.mediaDevices?.getUserMedia === "function"
  );
}

export interface ScannerControls {
  stop(): void;
}

/**
 * Streams the back camera into `video` and calls `onCode` once with the first
 * barcode read. Call `stop()` to release the camera.
 */
export async function scanFromCamera(
  video: HTMLVideoElement,
  onCode: (code: string) => void,
): Promise<ScannerControls> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: "environment" },
      // Small barcodes need pixels: ask for HD (the browser picks the closest).
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  });
  const [track] = stream.getVideoTracks();
  try {
    // Continuous autofocus where supported (not in TypeScript's DOM types).
    await track?.applyConstraints({
      advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
    });
  } catch {
    // Not supported: the camera's default focus is used.
  }

  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controls: ScannerControls = {
    stop() {
      stopped = true;
      clearTimeout(timer);
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
  };

  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  try {
    await video.play();
  } catch (error) {
    controls.stop();
    throw error;
  }

  const detector = await getNativeDetector();
  const reader = detector ? null : await getZxingReader();
  const canvas = document.createElement("canvas");
  let frame = 0;

  const tick = async () => {
    if (stopped) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    let code: string | null = null;
    if (w && h) {
      if (detector) {
        try {
          code =
            (await detector.detect(video))
              .map((barcode) => retailCode(barcode.rawValue))
              .find(Boolean) ?? null;
        } catch {
          code = null;
        }
      } else if (reader) {
        // Alternate: the band behind the on-screen guide box, enlarged (for
        // small barcodes), and the whole frame (for big or off-center ones).
        const view =
          frame++ % 2 === 0
            ? centered(w, h, 0.8, 0.45, Math.min(1600, Math.round(w * 0.8 * 2)))
            : { x: 0, y: 0, width: w, height: h, outWidth: Math.min(1280, w) };
        code = decodeView(reader, canvas, video, view);
      }
    }
    if (stopped) return;
    if (code) {
      controls.stop();
      onCode(code);
      return;
    }
    timer = setTimeout(() => void tick(), detector ? 120 : 40);
  };
  void tick();
  return controls;
}
