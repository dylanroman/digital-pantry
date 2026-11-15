import { nextJsConfig } from "@repo/eslint-config/next-js";

/** @type {import("eslint").Linter.Config[]} */
export default [
  // Tesseract.js bundles copied by scripts/copy-tesseract-assets.mjs.
  { ignores: ["public/tesseract/**"] },
  ...nextJsConfig,
];
