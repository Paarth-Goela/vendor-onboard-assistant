import { expect, test } from "@playwright/test";
import { fresh, noSidewaysScroll, runSample } from "./helpers";

/** Steps 10f, 10g and 10h: managing a vendor, the menu and tabs, and the test lab as its own section. */
test("menu on every team screen, five tabs with their own links, and back and refresh land on the same tab", async ({ page, request }) => {
  await fresh(request);
  for (const url of ["/", "/lab", "/lab/builder"]) {
    await page.goto(url);
    const menu = page.getByRole("navigation", { name: "Main" });
    for (const item of ["Vendors", "Needs you", "Waiting", "Done", "Test lab"]) await expect(menu.getByRole("link", { name: item })).toBeVisible();
  }
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Done" }).click();
  await expect(page).toHaveURL(/\?group=done/);
  await expect(page.getByRole("heading", { name: /^Done/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Needs you/ })).toHaveCount(0);

  await runSample(page, "Indian normal vendor");
  await expect(page.getByRole("heading", { name: "Everything agrees. Ready to approve" })).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "This vendor" });
  await tabs.getByRole("link", { name: "Checks" }).click();
  await expect(page).toHaveURL(/tab=checks/);
  await tabs.getByRole("link", { name: "Papers" }).click();
  await expect(page).toHaveURL(/tab=papers/);
  await expect(page.getByRole("heading", { name: "PAN card" })).toBeVisible();
  await page.reload();
  await expect(tabs.getByRole("link", { name: "Papers" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page).toHaveURL(/tab=checks/);
  await expect(tabs.getByRole("link", { name: "Checks" })).toHaveAttribute("aria-current", "page");
  await page.setViewportSize({ width: 375, height: 800 });
  await noSidewaysScroll(page);
});

test("search, filter and sort the vendors, each with its own link", async ({ page, request }) => {
  await fresh(request);
  await page.goto("/");
  await page.getByLabel("Search by name, case code or contact").fill("kaveri");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/q=kaveri/);
  await expect(page.getByText("Kaveri Textiles Pvt Ltd")).toBeVisible();
  await expect(page.getByText("Lakeshore Design LLC")).toHaveCount(0);
  await page.goto("/?country=USA&sort=name");
  await expect(page.getByText("Lakeshore Design LLC")).toBeVisible();
  await expect(page.getByText("Kaveri Textiles Pvt Ltd")).toHaveCount(0);
});

test("edit, note, write to the vendor and hold: each is saved in the history, and a message with an account number is refused", async ({ page, request }) => {
  await fresh(request);
  await runSample(page, "Indian normal vendor");
  await expect(page.getByRole("heading", { name: "Everything agrees. Ready to approve" })).toBeVisible();
  const url = page.url().split("?")[0];

  // The bank call, then a new trusted contact undoes it. Wait for the finished run to settle on the page first.
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "I checked the register" }).click();
  await page.getByRole("button", { name: "They confirmed it" }).click();
  await expect(page.getByText(/Confirmed by phone with Asha Pillai/)).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel(/^Trusted contact/).fill("Vikram Rao");
  await page.getByLabel("Email for alerts").fill("asha@example.test");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Vikram Rao").first()).toBeVisible();
  await expect(page.getByText(/Confirmed by phone with Asha Pillai/)).toHaveCount(0);

  await page.getByLabel("Add a note").fill("Asha is on leave until January.");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Asha is on leave until January.")).toBeVisible();

  await page.getByLabel("Why put it on hold?").fill("Waiting for our finance team");
  await page.getByRole("button", { name: "Put on hold" }).click();
  await expect(page.getByRole("heading", { name: "This case is on hold" })).toBeVisible();
  await expect(page.getByText(/The case is on hold\. Take it off hold first/).first()).toBeVisible();
  await page.getByRole("button", { name: "Take it off hold" }).click();
  await expect(page.getByRole("heading", { name: "Hold" })).toBeVisible();

  await page.goto(`${url}?tab=messages`);
  await page.getByLabel("Your message").fill("Please confirm your account 50200048113370.");
  await page.getByRole("button", { name: "Send to the vendor" }).click();
  await expect(page.getByText(/Take out the long number/)).toBeVisible();
  await page.getByLabel("Your message").fill("Thank you, we have everything we need for now.");
  await page.getByRole("button", { name: "Send to the vendor" }).click();
  await expect(page.locator(".chat").getByText("Thank you, we have everything we need for now.")).toBeVisible();

  await page.goto(`${url}?tab=history`);
  for (const line of [/Changed the trusted contact from Asha Pillai to Vikram Rao. The bank confirmation was undone/, /Changed the email for alerts/, /Added a note/, /Put the case on hold: Waiting for our finance team/, /Took the case off hold/, /Wrote to the vendor/]) {
    await expect(page.getByText(line)).toBeVisible();
  }
});

test("step 10h: a real vendor's page has no test lab strip", async ({ page, request }) => {
  await fresh(request);
  const made = await (await request.post("/api/cases", { data: { name: "Real Vendor Pvt Ltd", contact: "Rita Real" } })).json();
  await page.goto(`/vendor/${made.id}`);
  await expect(page.locator(".lab-strip-case, .lab-strip-top")).toHaveCount(0);
  await runSample(page, "Indian normal vendor");
  await expect(page.locator(".lab-strip-case")).toHaveCount(1);
});
