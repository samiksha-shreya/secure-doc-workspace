import { expect, test } from "@playwright/test";
import { body, expectSaved, newDocument, shareWithBen, signInAs, typeAtEnd } from "./helpers";

test("leaving right after typing keeps the edit", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Leave ${Date.now()}`);
  const url = alice.url();
  await typeAtEnd(alice, "typed just before leaving");
  await alice.getByRole("link", { name: "Back to documents" }).click();
  await expect(alice.getByRole("heading", { name: "Documents" })).toBeVisible();
  await alice.goto(url);
  await expect(body(alice)).toContainText("typed just before leaving");
});

test("a new title doesn't flash back to the old one", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, "First title");
  for (let i = 0; i < 12; i++) {
    expect(await alice.getByLabel("Document title").inputValue()).toBe("First title");
    await alice.waitForTimeout(100);
  }
});

test("undo leaves a collaborator's text alone", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Undo ${Date.now()}`);
  await shareWithBen(alice);
  await typeAtEnd(alice, "Alice wrote this.");
  await expectSaved(alice);

  const ben = await signInAs(browser, "ben");
  await ben.goto(alice.url());
  await expect(body(ben)).toContainText("Alice wrote this.");
  await typeAtEnd(ben, " Ben added this.");
  await expectSaved(ben);
  await expect(body(alice)).toContainText("Ben added this.", { timeout: 15_000 });

  await body(alice).focus();
  await alice.keyboard.press("ControlOrMeta+z");
  await expect(body(alice)).toContainText("Ben added this.");
  await expect(body(alice)).not.toContainText("Alice wrote this.");
});

test("a conflict keeps both versions, whichever one is chosen", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Conflict ${Date.now()}`);
  await shareWithBen(alice);
  const ben = await signInAs(browser, "ben");
  await ben.goto(alice.url());
  await expect(body(ben)).toBeVisible();

  // Alice stops hearing from the server, so she edits an out-of-date copy.
  await alice.route("**/sync", (route) => route.abort());
  await typeAtEnd(ben, "Ben's version");
  await expectSaved(ben);
  await typeAtEnd(alice, "Alice's version");
  await alice.getByRole("button", { name: "Use their version" }).click();
  await expect(body(alice)).toHaveText("Ben's version");
  await expectSaved(alice);

  await alice.getByRole("button", { name: "History" }).click();
  await expect(alice.getByRole("dialog").locator(".doc-prose")).toHaveText("Alice's version");
  await alice.getByRole("button", { name: "Restore this version" }).click();
  await expect(body(alice)).toHaveText("Alice's version");
});

test("a refused save stops and says why", async ({ browser }) => {
  const alice = await signInAs(browser, "alice");
  await newDocument(alice, `Refused ${Date.now()}`);
  let attempts = 0;
  await alice.route(/\/api\/documents\/[^/]+$/, (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    attempts++;
    return route.fulfill({ status: 413, json: { error: "This document is too large to save." } });
  });
  await typeAtEnd(alice, "x");
  await expect(alice.getByText(/too large to save/)).toBeVisible();
  await alice.waitForTimeout(3000);
  expect(attempts).toBe(1);
});
