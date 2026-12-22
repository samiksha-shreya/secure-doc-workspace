import { expect, test } from "@playwright/test";
import { body, expectSaved, newDocument, shareWithBen, signInAs, typeAtEnd } from "./helpers";

test("table edits arrive in another account without being rearranged", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Tables ${Date.now()}`);
  await shareWithBen(alice);
  await body(alice).click();
  await alice.getByRole("button", { name: "Insert table" }).click();
  await expect(body(alice).locator("tr")).toHaveCount(3);
  await expectSaved(alice);
  const bob = await signInAs(browser, "bob");
  await bob.goto(alice.url());
  await expect(body(bob).locator("tr")).toHaveCount(3);

  await body(alice).locator("td").first().click();
  await alice.getByRole("button", { name: "Add row" }).click();
  await expect(body(bob).locator("tr")).toHaveCount(4, { timeout: 8000 });
  for (const row of await body(bob).locator("tr").all()) await expect(row.locator("th, td")).toHaveCount(3);
  await expect(body(bob).locator("table")).toHaveCount(1);
});

test("commenting just after someone else's edit isn't a conflict", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Comment race ${Date.now()}`);
  await shareWithBen(alice);
  await typeAtEnd(alice, "Launch is in February.");
  await expectSaved(alice);
  const bob = await signInAs(browser, "bob");
  await bob.goto(alice.url());
  await expect(body(bob)).toContainText("February");

  // Alice stops hearing about changes, so she comments on an old version.
  await alice.route("**/sync", (route) => route.abort());
  await typeAtEnd(bob, " Ben agrees.");
  await expectSaved(bob);
  await body(alice).getByText("Launch is in February.").dblclick({ position: { x: 10, y: 10 } });
  await alice.getByRole("button", { name: "Comment", exact: true }).click();
  await alice.getByLabel("New comment").fill("Which date?");
  await alice.getByRole("button", { name: "Comment", exact: true }).last().click();

  await expect(body(alice)).toContainText("Ben agrees.");
  await expect(body(alice).locator("[data-comment]")).toHaveText("Launch");
  await expectSaved(alice);
  await expect(alice.getByRole("button", { name: "Keep my version" })).toBeHidden();
  await expect(body(bob).locator("[data-comment]")).toHaveText("Launch", { timeout: 8000 });
});

test("an image copied from another document is copied into this one", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Source ${Date.now()}`);
  await alice.locator('input[aria-label="Insert image"]').setInputFiles("tests/fixtures/signups-chart.png");
  const source = await body(alice).locator("img").getAttribute("src");
  await expectSaved(alice);
  await newDocument(alice, `Target ${Date.now()}`);
  const id = alice.url().split("/").pop()!;
  await body(alice).evaluate((element, src) => {
    const data = new DataTransfer();
    data.setData("text/html", `<p>Copied</p><img src="${src}">`);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, source);
  await expect(body(alice).locator("img")).toHaveAttribute("src", new RegExp(id));
});
