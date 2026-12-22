import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { body, expectSaved, newDocument, shareWithBen, signInAs } from "./helpers";

const PICTURE = "tests/fixtures/wide.png";
const loaded = (image: HTMLImageElement) => image.complete && image.naturalWidth > 0;

test("images and attachments reach the people a document is shared with", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Files ${Date.now()}`);
  await shareWithBen(alice);

  // Insert from the toolbar, then paste a second image. The first is over 2000 px wide, so it's resized.
  await alice.locator('input[aria-label="Insert image"]').setInputFiles(PICTURE);
  await expect(body(alice).locator("img")).toHaveCount(1);
  await body(alice).evaluate((element, base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], "pasted.png", { type: "image/png" }));
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, readFileSync("tests/fixtures/signups-chart.png").toString("base64"));
  await expect(body(alice).locator("img")).toHaveCount(2);
  await expectSaved(alice);

  await alice.locator('input[aria-label="Attach a file"]').setInputFiles("tests/fixtures/vendor-review.docx");
  await expect(alice.getByRole("link", { name: /vendor-review.docx/ })).toBeVisible();

  const bob = await signInAs(browser, "bob");
  await bob.goto(alice.url());
  await expect(body(bob).locator("img")).toHaveCount(2);
  for (const image of await body(bob).locator("img").all()) await expect.poll(() => image.evaluate(loaded)).toBe(true);
  const download = bob.waitForEvent("download");
  await bob.getByRole("link", { name: /vendor-review.docx/ }).click();
  expect(readFileSync(await (await download).path())).toEqual(readFileSync("tests/fixtures/vendor-review.docx"));

  // Someone without access can't fetch the image directly.
  const source = await body(bob).locator("img").first().getAttribute("src");
  const charlie = await signInAs(browser, "charlie");
  expect((await charlie.request.get(source!)).status()).toBe(404);
});

test("a Word file keeps its images", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await alice.locator('input[type="file"]').setInputFiles("tests/fixtures/with-image.docx");
  await expect(body(alice)).toContainText("The new sign is up:");
  await expect.poll(() => body(alice).locator("img").evaluate(loaded)).toBe(true);
});
