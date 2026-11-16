import { writeFileSync } from "node:fs";

import { chromium } from "@playwright/test";

import { WEB_URL } from "../playwright.config";
import { barcodePhoto } from "./barcode-image";
import {
  createPantryViaUi,
  createUser,
  expect,
  signIn,
  test,
} from "./fixtures";

// Chromium can use a video file as the camera. Each case renders a barcode
// that's small in a 1280×720 frame (it doesn't fill the on-screen guide box),
// saves it as Motion JPEG, and scans it with "Scan with camera".
for (const { name, module } of [
  { name: "about a quarter of the frame wide", module: 3 },
  { name: "about a fifth of the frame wide", module: 2.2 },
]) {
  test(`live camera scanning reads a barcode ${name}`, async ({
    page,
  }, testInfo) => {
    const frame = await barcodePhoto(page, "016000124790", {
      width: 1280,
      height: 720,
      module,
      blur: 0.8,
    });
    const video = testInfo.outputPath("camera.mjpeg");
    writeFileSync(
      video,
      Buffer.concat(Array.from({ length: 10 }, () => frame)),
    );

    const browser = await chromium.launch({
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-video-capture=${video}`,
      ],
    });
    try {
      const context = await browser.newContext({
        baseURL: WEB_URL,
        permissions: ["camera"],
      });
      const camera = await context.newPage();
      await signIn(camera, await createUser("Cam", "Era"));
      await createPantryViaUi(camera, "Camera Shelf");
      await camera.getByRole("button", { name: "Add food" }).first().click();
      const dialog = camera.getByRole("dialog");
      await dialog.getByRole("tab", { name: "Barcode" }).click();
      await dialog.getByRole("button", { name: "Scan with camera" }).click();
      await expect(dialog.getByText("Barcode 016000124790")).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        dialog
          .getByRole("list", { name: "Barcode results" })
          .getByText("Honey Nut Cheerios"),
      ).toBeVisible();
      // The camera is released after a successful scan.
      await expect(
        dialog.getByRole("button", { name: "Scan with camera" }),
      ).toBeVisible();
    } finally {
      await browser.close();
    }
  });
}
