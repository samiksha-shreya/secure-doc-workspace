import { expect, type Browser, type Page } from "@playwright/test";

/** Opens a separate browser session signed in as one of the documented test accounts. */
export async function signInAs(browser: Browser, username: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("datastride-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
  return page;
}

export async function newDocument(page: Page, title: string) {
  await page.goto("/documents");
  await page.getByRole("button", { name: "New document" }).click();
  await page.getByLabel("Document title").fill(title);
  await page.getByLabel("Document title").press("Enter");
  await expect(page).toHaveTitle(`${title} · Secure Docs`);
}

export const body = (page: Page) => page.getByLabel("Document body");
export const expectSaved = (page: Page) => expect(page.getByTestId("save-status")).toHaveText("Saved");

/** Puts the cursor at the end of the document and types. */
export async function typeAtEnd(page: Page, text: string) {
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
}

export async function shareWithBen(page: Page) {
  const id = page.url().split("/").pop();
  const response = await page.request.post(`/api/documents/${id}/shares`, {
    data: { username: "bob", role: "editor" },
  });
  expect(response.ok()).toBe(true);
}
