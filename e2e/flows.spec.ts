import { expect, test } from "@playwright/test";
import { fresh, noSidewaysScroll, runSample } from "./helpers";

test.beforeEach(async ({ request }) => fresh(request));

test("dashboard shows the sample history after a reset", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're all caught up");
  await expect(page.getByRole("link", { name: /Kaveri Textiles Pvt Ltd/ })).toBeVisible();
  await expect(page.getByText("Sample history. Approved before the demo started").first()).toBeVisible();
});

test("Coromandel goes from a sample button to approved, and Approve stays locked until it may be used", async ({ page }) => {
  await runSample(page, "Indian normal vendor");
  await expect(page.getByRole("heading", { name: "Everything agrees. Ready to approve" })).toBeVisible();
  // Locked: marked disabled for screen readers, and the screen lists exactly what is missing.
  await expect(page.getByRole("button", { name: /^Approve Coromandel/ })).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText(/Approve is locked\. Waiting for:/).first()).toBeVisible();
  await page.getByRole("button", { name: "I checked the register" }).click();
  await page.getByRole("button", { name: "They confirmed it" }).click();
  await expect(page.getByText(/Confirmed by phone with Asha Pillai/)).toBeVisible();
  await page.getByRole("button", { name: /Use “All checks passed/ }).click();
  await page.getByRole("button", { name: /^Approve Coromandel/ }).click();
  await expect(page.getByRole("heading", { name: "This vendor can be paid" })).toBeVisible();
  await page.getByRole("link", { name: "Messages" }).click(); // messages have their own tab
  await expect(page.getByText("You're set up.")).toBeVisible();
});

test("the server refuses Approve even if the screen is skipped", async ({ page, request }) => {
  await runSample(page, "Indian normal vendor");
  await expect(page.getByRole("heading", { name: "Everything agrees. Ready to approve" })).toBeVisible();
  const caseId = page.url().split("/vendor/")[1];
  const res = await request.post("/api/decisions", { data: { caseId, action: "approve", reason: "skip the screen" } });
  expect(res.status()).toBe(409);
  expect((await res.json()).error).toContain("Approve is locked");
});

test("case 3: the bank change, confirmed", async ({ page }) => {
  await runSample(page, "Case 3. The changed bank account");
  await page.getByRole("button", { name: "Reply with a letter for a different account" }).click();
  await expect(page.getByRole("heading", { name: "The bank account has changed" })).toBeVisible();
  await page.getByRole("button", { name: "They confirmed the change" }).click();
  await expect(page.getByRole("heading", { name: "Everything agrees. Ready to approve" })).toBeVisible();
});

test("case 3: the bank change, refused", async ({ page }) => {
  await runSample(page, "Case 3. The changed bank account");
  await page.getByRole("button", { name: "Reply with a letter for a different account" }).click();
  await expect(page.getByRole("heading", { name: "The bank account has changed" })).toBeVisible();
  await page.getByRole("button", { name: "They did not ask for this" }).click();
  await expect(page.getByRole("heading", { name: "You refused the bank change" })).toBeVisible();
  await page.getByRole("link", { name: "Messages" }).click();
  await expect(page.getByText("We still need one thing: a bank letter for the account number in your first form, in your legal name.")).toBeVisible();
});

test("case 1 asks for three things, then only the one left", async ({ page }) => {
  await runSample(page, "Case 1. The everyday mess");
  await expect(page.getByRole("heading", { name: "Waiting for 3 things from the vendor" })).toBeVisible();
  await page.getByRole("button", { name: "Reply with the two tax papers" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for 1 more thing" })).toBeVisible();
});

test("works at 375 pixels wide with no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const url of ["/", "/lab", "/lab/builder", "/form"]) {
    await page.goto(url);
    await noSidewaysScroll(page);
  }
  await runSample(page, "Case 1. The everyday mess");
  await expect(page.getByRole("heading", { name: "Waiting for 3 things from the vendor" })).toBeVisible();
  await noSidewaysScroll(page);
});

test("a case can be started with the keyboard alone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start a case" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Keyboard Test Pvt Ltd");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Kim Keys");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Send this link to the vendor" })).toBeVisible();
  await expect(page.getByText(/\/form\?case=V-/)).toBeVisible();
  // Step 10e: our AI form is the only way in. No screen offers the Google Form.
  await expect(page.getByText(/Google Form/)).toHaveCount(0);
});

test("step 10e: no screen offers the Google Form, and a new case shows one link to our AI form", async ({ page, request }) => {
  await fresh(request);
  for (const url of ["/", "/lab", "/lab/builder", "/form"]) {
    await page.goto(url);
    await expect(page.getByText(/Google Form/)).toHaveCount(0);
  }
  const made = await request.post("/api/cases", { data: { name: "One Link Pvt Ltd", contact: "Lee One" } });
  const { id, code } = await made.json();
  await page.goto(`/vendor/${id}`);
  await expect(page.getByRole("heading", { name: "Waiting for the vendor to fill in our form" })).toBeVisible();
  await expect(page.getByText(new RegExp(`/form\\?case=${code}`))).toBeVisible();
  await expect(page.getByText(/Google Form/)).toHaveCount(0);
});
