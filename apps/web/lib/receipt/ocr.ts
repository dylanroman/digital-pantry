/**
 * Reads receipt text from a photo with Tesseract.js, entirely in the
 * browser. The worker, engine and English data are served from
 * /public/tesseract (scripts/copy-tesseract-assets.mjs), so the photo never
 * leaves the device. Browser-only: import it from client components.
 */

/** Longest side after resizing; small photos are scaled up for OCR. */
const MAX_SIDE = 2400;
const MIN_WIDTH = 1200;

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Grayscale + contrast stretch, resized to a size Tesseract reads well.
 * Thermal receipts are low-contrast and often photographed small.
 */
export async function prepareReceiptImage(
  file: Blob,
): Promise<HTMLCanvasElement> {
  const image = await loadImage(file);
  const { naturalWidth: w, naturalHeight: h } = image;
  let scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  if (w * scale < MIN_WIDTH) scale = Math.min(MIN_WIDTH / w, MAX_SIDE / h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return canvas;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  const gray = new Uint8ClampedArray(data.length / 4);
  const histogram = new Uint32Array(256);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const value = Math.round(
      0.299 * (data[i] ?? 0) +
        0.587 * (data[i + 1] ?? 0) +
        0.114 * (data[i + 2] ?? 0),
    );
    gray[p] = value;
    histogram[value] = (histogram[value] ?? 0) + 1;
  }
  // Stretch between the 2nd and 98th percentiles.
  const total = gray.length;
  let low = 0;
  let high = 255;
  for (let sum = 0, v = 0; v < 256; v++) {
    sum += histogram[v] ?? 0;
    if (sum >= total * 0.02) {
      low = v;
      break;
    }
  }
  for (let sum = 0, v = 255; v >= 0; v--) {
    sum += histogram[v] ?? 0;
    if (sum >= total * 0.02) {
      high = v;
      break;
    }
  }
  const range = Math.max(1, high - low);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const value = (((gray[p] ?? 0) - low) * 255) / range;
    data[i] = data[i + 1] = data[i + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

/** OCR progress from 0 to 1 (loading the engine counts as the first 10%). */
export type ProgressHandler = (progress: number) => void;

export async function readReceiptText(
  file: Blob,
  onProgress: ProgressHandler = () => {},
): Promise<string> {
  const canvas = await prepareReceiptImage(file);
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  const base = `${window.location.origin}/tesseract`;
  onProgress(0.02);
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/core`,
    langPath: `${base}/lang`,
    logger: (message: { status: string; progress: number }) => {
      if (message.status === "recognizing text") {
        onProgress(0.1 + message.progress * 0.9);
      } else if (message.status.startsWith("loading")) {
        onProgress(Math.min(0.1, 0.02 + message.progress * 0.08));
      }
    },
  });
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_COLUMN,
      preserve_interword_spaces: "1",
    });
    const { data } = await worker.recognize(canvas);
    onProgress(1);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
