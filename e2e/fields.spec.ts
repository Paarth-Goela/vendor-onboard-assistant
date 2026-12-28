import { expect, test } from "@playwright/test";
import { fresh, noSidewaysScroll } from "./helpers";

/** Instant plain-code checks on single answers, in Start a case and in our form. No email is sent here. */
test("Start a case and our form catch typing mistakes at once, and the server refuses them too", async ({ page, request }) => {
  await fresh(request);
  await page.goto("/");
  await page.getByRole("button", { name: "Start a case" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Which vendor?").fill("Field Test Pvt Ltd");
  await dlg.getByLabel("Who do we already know there?").fill("Priya Rao");

  // Phone: too few digits, then no country code, then right
  const phone = dlg.getByLabel(/Their phone/);
  await phone.fill("+91 98765 4321");
  await phone.blur();
  await expect(dlg.getByText("An Indian mobile number has 10 digits after +91. This one has 9.")).toBeVisible();
  await expect(phone).toHaveAttribute("aria-invalid", "true");
  await phone.fill("9876543210");
  await expect(dlg.getByText("Start with the country code: +91 for India or +1 for the USA.")).toBeVisible();
  await phone.fill("+91 98765 43210");
  await expect(dlg.locator(".fe:not(:empty)")).toHaveCount(0);

  // Email: a bad address is pointed out; then left empty, so nothing is emailed in this test
  const email = dlg.getByLabel(/Vendor's email/);
  await email.fill("priya@fieldtest");
  await email.blur();
  await expect(dlg.getByText(/does not look like an email address/)).toBeVisible();
  await dlg.getByRole("button", { name: "Get the form link" }).click();
  await expect(dlg.getByText("Fix the box with a note under it first.")).toBeVisible();
  await email.fill("");

  await page.setViewportSize({ width: 375, height: 800 });
  await noSidewaysScroll(page);
  await page.setViewportSize({ width: 1280, height: 900 });

  await dlg.getByRole("button", { name: "Get the form link" }).click();
  await expect(dlg.getByRole("heading", { name: "Send this link to the vendor" })).toBeVisible();
  const link = (await dlg.getByText(/\/form\?case=V-/).textContent())!.trim();

  // The case page shows the phone our team typed
  await dlg.getByRole("button", { name: "Open the case" }).click();
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(page.getByText("Started the case with Priya Rao, +91 98765 43210, as the trusted contact")).toBeVisible();

  // The server checks too, even if the screen is skipped
  const bad = await request.post("/api/cases", { data: { name: "Skip Test Pvt Ltd", contact: "Sam", phone: "+1 115 555 0132" } });
  expect(bad.status()).toBe(409); // the app answers every refusal with 409
  expect((await bad.json()).error).toContain("Trusted contact's phone: That is not a US number");

  // Our form: account number length by the bank's country, and the two numbers must match
  await page.goto(new URL(link).pathname + new URL(link).search);
  await page.getByLabel("Which country is your company in?").selectOption("India");
  await page.getByLabel("Which office will we pay?").selectOption("India");
  const a1 = page.getByLabel("Bank account number", { exact: true });
  const a2 = page.getByLabel("Bank account number again");
  await a1.fill("12345");
  await a1.blur();
  await expect(page.getByText("That is 5 digits. Bank account numbers in India have at least 9.")).toBeVisible();
  await a1.fill("50200O48113370");
  await expect(page.getByText("Use digits only. Spaces and dashes are fine.")).toBeVisible();
  await a1.fill("5020 0048 113370");
  await a2.fill("50200048113371");
  await a2.blur();
  await expect(page.getByText(/The two account numbers are not the same/)).toBeVisible();
  await page.getByRole("button", { name: "Send my form" }).click();
  await expect(page.getByText("Fix the box with a note under it first.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Thank you, we have your form" })).toHaveCount(0);
  await a2.fill("50200048113370");
  await expect(page.locator(".fe:not(:empty)")).toHaveCount(0);
});
