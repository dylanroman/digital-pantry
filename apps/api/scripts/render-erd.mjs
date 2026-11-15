// Renders docs/erd.mmd to docs/erd.jpeg (pnpm docs:erd).
// Needs Docker (pinned mermaid-cli image) and either macOS `sips` or ImageMagick.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { userInfo } from "node:os";

const docs = resolve(import.meta.dirname, "../docs");
const png = resolve(docs, "erd.png");
const jpeg = resolve(docs, "erd.jpeg");
const { uid, gid } = userInfo();

execFileSync(
  "docker",
  [
    "run",
    "--rm",
    ...(uid >= 0 ? ["-u", `${uid}:${gid}`] : []),
    "-v",
    `${docs}:/data`,
    "minlag/mermaid-cli:12.0.0",
    "-i",
    "erd.mmd",
    "-o",
    "erd.png",
    "-b",
    "white",
    "-s",
    "3",
  ],
  { stdio: "inherit" },
);

const run = (cmd, args) => {
  try {
    execFileSync(cmd, args, { stdio: "inherit" });
    return true;
  } catch {
    return false;
  }
};

const converted =
  (process.platform === "darwin" &&
    run("sips", [
      "-s",
      "format",
      "jpeg",
      "-s",
      "formatOptions",
      "92",
      png,
      "--out",
      jpeg,
    ])) ||
  run("magick", [png, "-quality", "92", jpeg]) ||
  run("convert", [png, "-quality", "92", jpeg]);

if (!converted) {
  console.error(
    "Rendered docs/erd.png but could not convert it to JPEG (install ImageMagick).",
  );
  process.exit(1);
}
rmSync(png);
console.log("Updated docs/erd.jpeg");
