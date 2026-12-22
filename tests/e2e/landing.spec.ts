import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers";

test("a visitor can try the page, then open a demo without an account", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Write it together." })).toBeVisible();

  const editor = page.getByLabel("Try the editor");
  await page.getByRole("button", { name: "Resolve" }).click({ timeout: 20_000 });
  await expect(editor).toContainText("from 7:30 pm");
  await editor.getByText("Friday dinner").click();
  await page.keyboard.type("Hi ");
  await expect(editor).toContainText("Hi ");

  await page.getByRole("tab", { name: /Shared with me/ }).click();
  await page.getByRole("button", { name: "Open Studio handbook in the demo" }).click();
  await expect(page.getByText("View only")).toBeVisible();

  // It's an ordinary workspace: documents can be opened, edited and saved.
  await page.getByRole("link", { name: "Back to documents" }).click();
  await page.getByRole("link", { name: "Open Spring launch plan" }).click();
  await expect(page.getByRole("button", { name: "Comments (1 open)" })).toBeVisible();
  await page.getByLabel("Document body").getByText("Press kit").click();
  await page.keyboard.type("!");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { name: "Make your first page." })).toBeVisible();
});

test("the history example plays by itself and can be dragged", async ({ page }) => {
  await page.goto("/");
  const slider = page.getByRole("slider");
  await slider.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await expect(slider).toHaveValue("4", { timeout: 12_000 });
  await slider.fill("0");
  await expect(page.getByText("We are writing to inform you")).toBeVisible();
});

test("the landing page still opens when signed in, and warns before the demo signs you out", async ({ browser }) => {
  const page = await signInAs(browser, "priya");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Write it together." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveCount(0);

  let warning = "";
  page.once("dialog", (dialog) => { warning = dialog.message(); void dialog.dismiss(); });
  await page.getByRole("button", { name: "Open the demo" }).click();
  expect(warning).toContain("signs you out of priya");

  await page.getByRole("link", { name: "Open your documents" }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Priya/ })).toBeVisible();
});

test("a demo visitor can go back to the landing page and return to the same demo", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open the demo" }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guest" })).toHaveCount(0);
  await page.getByRole("link", { name: /^Exit/ }).click();
  await expect(page.getByRole("link", { name: "Create account" })).toBeVisible();
  await page.getByRole("link", { name: "Back to demo" }).click();
  await expect(page.getByText("This demo is yours alone")).toBeVisible();
});
