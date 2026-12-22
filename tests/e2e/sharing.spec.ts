import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers";

test("a new person signs up, signs out and signs back in", async ({ page }) => {
  const username = `maya-${Date.now()}`;
  await page.goto("/signup");
  await page.getByLabel("Name", { exact: true }).fill("Maya Lind");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("a long password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("You don't have any documents yet.")).toBeVisible();

  await page.getByRole("button", { name: /Maya Lind/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("wrong password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("a long password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
});

test("create, format, share, and see edits arrive in another account", async ({ browser }) => {
  const title = `E2E plan ${Date.now()}`;

  // Alice creates and formats a document.
  const alice = await signInAs(browser, "alice");
  await alice.getByRole("button", { name: "New document" }).click();
  await alice.getByLabel("Document title").fill(title);
  await alice.getByLabel("Document title").press("Enter");
  const body = alice.getByLabel("Document body");
  await body.click();
  await alice.getByRole("button", { name: "Bold" }).click();
  await alice.keyboard.type("Bold start. ");
  await alice.getByRole("button", { name: "Bold" }).click();
  await alice.keyboard.type("Plain text.");
  await expect(alice.getByTestId("save-status")).toHaveText("Saved");
  await expect(body.locator("strong")).toHaveText("Bold start.");

  // Formatting survives a reload.
  await alice.reload();
  await expect(alice.getByLabel("Document body").locator("strong")).toHaveText("Bold start.");

  // Alice shares with Ben as an editor.
  await alice.getByRole("button", { name: "Share" }).click();
  await alice.getByLabel("Username").fill("ben");
  await alice.getByRole("dialog").getByRole("button", { name: "Share", exact: true }).click();
  await expect(alice.getByRole("dialog").getByRole("listitem").filter({ hasText: "Ben Ortiz" })).toBeVisible();
  await alice.getByRole("button", { name: "Close" }).click();

  // Ben sees it under "Shared with me", opens it, and edits.
  const ben = await signInAs(browser, "ben");
  await ben.getByRole("tab", { name: /Shared with me/ }).click();
  await ben.getByRole("link", { name: `Open ${title}` }).click();
  await expect(ben.getByText(/Alice Chen's document · Can edit/)).toBeVisible();
  await ben.getByLabel("Document body").click();
  await ben.keyboard.press("End");
  await ben.keyboard.type(" Ben was here.");
  await expect(ben.getByTestId("save-status")).toHaveText("Saved");

  // Alice sees Ben in the document, and his edit appears without a reload.
  await expect(alice.getByLabel(/Also here: Ben Ortiz/)).toBeVisible({ timeout: 15_000 });
  await expect(alice.getByLabel("Document body")).toContainText("Ben was here.", { timeout: 15_000 });

  // Sam was never given access.
  const sam = await signInAs(browser, "sam");
  await sam.goto(alice.url());
  await expect(sam.getByRole("heading", { name: "You can't open this document" })).toBeVisible();
});
