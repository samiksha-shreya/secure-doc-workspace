import { expect, test } from "@playwright/test";
import { body, expectSaved, newDocument, shareWithBen, signInAs, typeAtEnd } from "./helpers";

test("comment on text, reply from another account, and resolve", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Comments ${Date.now()}`);
  await shareWithBen(alice);
  await typeAtEnd(alice, "Launch is in February.");
  await body(alice).getByText("Launch is in February.").dblclick({ position: { x: 10, y: 10 } });
  await alice.getByRole("button", { name: "Comment", exact: true }).click();
  await alice.getByLabel("New comment").fill("Which date exactly?");
  await alice.getByRole("button", { name: "Comment", exact: true }).last().click();
  const highlighted = body(alice).locator("[data-comment]");
  await expect(highlighted).toHaveText("Launch");
  await expect(highlighted).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expectSaved(alice);

  const bob = await signInAs(browser, "bob");
  await bob.goto(alice.url());
  await expect(bob.getByRole("button", { name: "Comments (1 open)" })).toBeVisible();
  await body(bob).locator("[data-comment]").click();
  await expect(bob.getByText("Which date exactly?")).toBeVisible();
  await bob.getByLabel("Reply").fill("The 10th.");
  await bob.getByRole("button", { name: "Reply" }).click();

  await expect(alice.getByText("The 10th.")).toBeVisible({ timeout: 8000 });
  await alice.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(alice.getByRole("button", { name: "Comments (0 open)" })).toBeVisible();
  await expect(highlighted).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});
