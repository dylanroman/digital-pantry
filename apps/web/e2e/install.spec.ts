import { expect, test } from "./fixtures";

test("signed-out browsers can read the manifest and its icons", async ({
  request,
}) => {
  const response = await request.get("/manifest.webmanifest", {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(200);
  const manifest = (await response.json()) as {
    display: string;
    icons: { src: string; purpose?: string }[];
  };
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  for (const { src } of manifest.icons) {
    const icon = await request.get(src, { maxRedirects: 0 });
    expect(icon.status()).toBe(200);
    expect(icon.headers()["content-type"]).toBe("image/png");
  }

  const login = await (await request.get("/login")).text();
  expect(login).toContain('rel="manifest"');
  const links = [...login.matchAll(/<link rel="(?:apple-touch-)?icon"[^>]*>/g)];
  const hrefs = links.map(([link]) => /href="([^"]+)"/.exec(link)?.[1] ?? "");
  expect(hrefs).toHaveLength(2);
  for (const href of hrefs) {
    expect((await request.get(href, { maxRedirects: 0 })).status()).toBe(200);
  }
});

test("Chrome finds the site installable", async ({ page }) => {
  await page.goto("/login");
  const cdp = await page.context().newCDPSession(page);
  const { errors } = await cdp.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  const { installabilityErrors } = await cdp.send(
    "Page.getInstallabilityErrors",
  );
  // Test browsers run in incognito-like contexts, where nothing installs.
  expect(
    installabilityErrors
      .map((e) => e.errorId)
      .filter((id) => id !== "in-incognito"),
  ).toEqual([]);
});

test("install from the account page", async ({ page, user: _user }) => {
  await page.goto("/pantries");
  // What Chrome fires, with a prompt the person accepts.
  await page.evaluate(() => {
    const event = Object.assign(
      new Event("beforeinstallprompt", { cancelable: true }),
      {
        prompt: () => {
          window.dispatchEvent(new Event("appinstalled"));
          return Promise.resolve();
        },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      },
    );
    window.dispatchEvent(event);
  });
  await page.getByRole("link", { name: "Account" }).click();
  await page.getByRole("button", { name: "Install app" }).click();
  await expect(
    page.getByText("Digital Pantry is installed on this device."),
  ).toBeVisible();
});

test.describe("on an iPhone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });
  test("says how to add it to the home screen", async ({
    page,
    user: _user,
  }) => {
    await page.goto("/account");
    await expect(page.getByText(/tap Share, then Add to Home/)).toBeVisible();
  });
});
