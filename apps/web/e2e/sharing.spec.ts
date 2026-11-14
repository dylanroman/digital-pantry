import {
  createPantryViaUi,
  createUser,
  expect,
  signIn,
  test,
} from "./fixtures";

test("invite a member, who accepts, sees the pantry, and leaves", async ({
  page,
  browser,
  user: _owner,
}) => {
  const guest = await createUser("Ian", "Invitee");
  await createPantryViaUi(page, "Shared Pantry");

  // Owner invites by email.
  await page.getByLabel("Invite someone").fill(guest.email);
  await page.getByRole("button", { name: "Send invite" }).click();
  const members = page.getByRole("region", { name: "Members" });
  await expect(members.getByText("Pending invites")).toBeVisible();
  await expect(members.getByText("Ian Invitee")).toBeVisible();

  // The guest accepts from their pantries page.
  const guestContext = await browser.newContext();
  const guestPage = await guestContext.newPage();
  await signIn(guestPage, guest);
  await guestPage.goto("/pantries");
  await expect(guestPage.getByText("You have an invite")).toBeVisible();
  await guestPage.getByRole("button", { name: "Accept" }).click();
  await expect(
    guestPage.getByRole("heading", { level: 1, name: "Shared Pantry" }),
  ).toBeVisible();

  // Members can't rename or delete, but can leave.
  await expect(guestPage.getByRole("button", { name: "Rename" })).toHaveCount(
    0,
  );
  await expect(
    guestPage.getByText("You're a member of this pantry"),
  ).toBeVisible();
  await guestPage.getByRole("button", { name: "Leave pantry" }).click();
  await guestPage
    .getByRole("alertdialog")
    .getByRole("button", { name: "Leave pantry" })
    .click();
  await expect(guestPage).toHaveURL(/\/pantries$/);
  await expect(
    guestPage.getByRole("heading", { name: "No pantries yet" }),
  ).toBeVisible();
  await guestContext.close();

  // The owner sees them gone after reloading.
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Members" }).getByText("Ian Invitee"),
  ).toHaveCount(0);
});

test("owner can revoke a pending invite", async ({ page, user: _owner }) => {
  const guest = await createUser("Rae", "Revoked");
  await createPantryViaUi(page, "Revoke Test");
  await page.getByLabel("Invite someone").fill(guest.email);
  await page.getByRole("button", { name: "Send invite" }).click();
  await page.getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("button", { name: "Revoke invite" }).click();
  await expect(page.getByText("Pending invites")).toHaveCount(0);
});

test("inviting an unknown email shows the API's error", async ({
  page,
  user: _owner,
}) => {
  await createPantryViaUi(page, "Lonely");
  await page.getByLabel("Invite someone").fill("nobody-here@example.com");
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(
    page.getByText("No user with that email was found"),
  ).toBeVisible();
});
