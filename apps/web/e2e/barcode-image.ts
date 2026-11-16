import type { Page } from "@playwright/test";

/**
 * Draws a real EAN-13 barcode (UPC-A codes get a leading 0) into a
 * phone-photo-sized JPEG: small in the frame, slightly blurred, on a
 * textured background. Used to test photo scanning without a camera.
 */
export interface BarcodePhotoOptions {
  /** Width of one bar module in pixels (a phone at arm's length: ~2-4). */
  module?: number;
  width?: number;
  height?: number;
  blur?: number;
  rotate?: 0 | 90;
}

export async function barcodePhoto(
  page: Page,
  code: string,
  options: BarcodePhotoOptions = {},
): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({
      code,
      module = 3,
      width = 4032,
      height = 3024,
      blur = 1,
      rotate = 0,
    }) => {
      const L = [
        "0001101",
        "0011001",
        "0010011",
        "0111101",
        "0100011",
        "0110001",
        "0101111",
        "0111011",
        "0110111",
        "0001011",
      ];
      const G = [
        "0100111",
        "0110011",
        "0011011",
        "0100001",
        "0011101",
        "0111001",
        "0000101",
        "0010001",
        "0001001",
        "0010111",
      ];
      const R = [
        "1110010",
        "1100110",
        "1101100",
        "1000010",
        "1011100",
        "1001110",
        "1010000",
        "1000100",
        "1001000",
        "1110100",
      ];
      const PARITY = [
        "LLLLLL",
        "LLGLGG",
        "LLGGLG",
        "LLGGGL",
        "LGLLGG",
        "LGGLLG",
        "LGGGLL",
        "LGLGLG",
        "LGLGGL",
        "LGGLGL",
      ];
      const ean = code.length === 12 ? `0${code}` : code;
      const d = ean.split("").map(Number);
      const digit = (i: number) => d[i] ?? 0;
      const parity = PARITY[digit(0)] ?? "LLLLLL";
      let bits = "101";
      for (let i = 1; i <= 6; i++)
        bits += (parity[i - 1] === "L" ? L : G)[digit(i)];
      bits += "01010";
      for (let i = 7; i <= 12; i++) bits += R[digit(i)];
      bits += "101";

      // The label: quiet zones, bars, digits.
      const label = document.createElement("canvas");
      const quiet = 11 * module;
      label.width = bits.length * module + quiet * 2;
      label.height = Math.round(label.width * 0.55);
      const l = label.getContext("2d")!;
      l.fillStyle = "#fff";
      l.fillRect(0, 0, label.width, label.height);
      l.fillStyle = "#111";
      [...bits].forEach((bit, i) => {
        if (bit === "1")
          l.fillRect(
            quiet + i * module,
            module * 4,
            module,
            label.height - module * 16,
          );
      });
      l.font = `${module * 8}px monospace`;
      l.textAlign = "center";
      l.fillText(ean, label.width / 2, label.height - module * 3);

      // The photo: a package-ish background with the label off-center.
      const photo = document.createElement("canvas");
      photo.width = rotate ? height : width;
      photo.height = rotate ? width : height;
      const p = photo.getContext("2d")!;
      const gradient = p.createLinearGradient(0, 0, photo.width, photo.height);
      gradient.addColorStop(0, "#c9a36b");
      gradient.addColorStop(1, "#8f6a3a");
      p.fillStyle = gradient;
      p.fillRect(0, 0, photo.width, photo.height);
      for (let i = 0; i < 4000; i++) {
        p.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
        p.fillRect(
          Math.random() * photo.width,
          Math.random() * photo.height,
          6,
          6,
        );
      }
      p.save();
      p.filter = `blur(${blur}px)`;
      p.translate(photo.width * 0.58, photo.height * 0.42);
      if (rotate) p.rotate(Math.PI / 2);
      p.drawImage(label, -label.width / 2, -label.height / 2);
      p.restore();
      return photo.toDataURL("image/jpeg", 0.85);
    },
    { code, ...options },
  );
  return Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
}
