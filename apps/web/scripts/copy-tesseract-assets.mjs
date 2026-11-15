// Copies Tesseract.js's worker, WebAssembly core and English data into
// public/tesseract so receipt OCR runs entirely from this app: the photo
// never leaves the device and nothing is fetched from a CDN.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const out = join(dirname(fileURLToPath(import.meta.url)), "../public/tesseract");
const tesseract = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(
  createRequire(join(tesseract, "package.json")).resolve(
    "tesseract.js-core/package.json",
  ),
);
const eng = dirname(require.resolve("@tesseract.js-data/eng/package.json"));

mkdirSync(join(out, "core"), { recursive: true });
mkdirSync(join(out, "lang"), { recursive: true });
copyFileSync(join(tesseract, "dist/worker.min.js"), join(out, "worker.min.js"));
// LSTM engine builds (with and without SIMD); Tesseract.js picks one.
for (const file of readdirSync(core)) {
  if (file.endsWith("-lstm.wasm.js")) {
    copyFileSync(join(core, file), join(out, "core", file));
  }
}
copyFileSync(
  join(eng, "4.0.0_best_int/eng.traineddata.gz"),
  join(out, "lang/eng.traineddata.gz"),
);
console.log("Copied Tesseract.js assets to public/tesseract");
