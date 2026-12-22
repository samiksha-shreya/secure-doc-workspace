import { expect, test } from "@playwright/test";
import { body, expectSaved, newDocument, signInAs } from "./helpers";

test("tables, checklists and text styles survive a reload", async ({ browser }) => {
  const page = await signInAs(browser, "alice");
  await newDocument(page, `Formatting ${Date.now()}`);

  await body(page).click();
  await page.getByLabel("Font size").selectOption("24");
  await page.getByLabel("Font", { exact: true }).selectOption("mono");
  await page.getByRole("button", { name: "Text colour and highlight" }).click();
  await page.getByRole("button", { name: "Text colour: Red" }).click();
  await expect(body(page)).toBeFocused();
  await page.keyboard.type("Styled");
  await page.getByRole("button", { name: "Alignment" }).click();
  await page.getByRole("button", { name: "Align center" }).click();

  await expect(body(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Checklist" }).click();
  await expect(body(page).getByRole("checkbox")).toBeVisible();
  await page.keyboard.type("Book the room");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");

  const top = (await body(page).boundingBox())!.y;
  await page.getByRole("button", { name: "Insert table" }).click();
  await expect(body(page).getByRole("table")).toBeVisible();
  expect(await body(page).boundingBox()).toMatchObject({ y: top });
  await page.keyboard.type("Owner");
  await page.getByRole("button", { name: "Add column" }).click();
  await body(page).getByRole("checkbox").check();
  await expectSaved(page);
  await page.reload();

  const styled = body(page).getByText("Styled");
  await expect(styled).toHaveCSS("color", "rgb(208, 69, 58)");
  await expect(styled).toHaveCSS("font-size", "24px");
  await expect(styled).toHaveCSS("font-family", /mono/);
  await expect(styled).toHaveCSS("text-align", "center");
  await expect(body(page).getByRole("checkbox")).toBeChecked();
  await expect(body(page).locator("tr").first().locator("th")).toHaveCount(4);
  await expect(body(page).locator("th").first()).toHaveText("Owner");
});

test("pasted black-on-white text stays readable in dark mode", async ({ browser }) => {
  const page = await signInAs(browser, "alice");
  await newDocument(page, `Paste ${Date.now()}`);
  await body(page).evaluate((element) => {
    const data = new DataTransfer();
    data.setData("text/html", `<p><span style="color:#000000;background-color:#ffffff;font-size:11pt">plain</span> <span style="color:rgb(200,40,40)">red</span></p>`);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(body(page)).toContainText("plain red");
  await expect(body(page).locator("span[style]")).toHaveText(["red"]);
});
