import { expect, test } from "@playwright/test";
import { fresh, noSidewaysScroll } from "./helpers";

/**
 * Our form runs the same fourteen checks before sending. Things that do not match show in red, and the vendor may
 * "Send anyway". Nothing is skipped: the run still checks everything, and the history says the form was sent anyway.
 */
for (const [label, size] of [
  ["laptop", { width: 1280, height: 900 }],
  ["phone", { width: 375, height: 800 }],
] as const) {
  test(`a typed account number that is not the one on the cheque shows in red, and the form can be sent anyway, at ${label} width`, async ({ page, request }) => {
    test.setTimeout(180_000);
    await fresh(request);
    await page.setViewportSize(size);
    await page.goto("/form");
    await page.getByLabel("Your company's legal name").fill("Coromandel Tiles Pvt Ltd");
    await page.getByLabel("Which country is your company in?").selectOption("India");
    await page.getByLabel("Which office will we pay?").selectOption("India");
    await page.getByLabel("What type of company are you?").selectOption("Private limited");
    await page.getByLabel("Part of a group of companies?").selectOption("No");
    // A well-shaped number, typed the same twice, so no box has a note: but it is not the one on the cheque.
    await page.getByLabel("Bank account number", { exact: true }).fill("50200048113371");
    await page.getByLabel("Bank account number again").fill("50200048113371");

    // Missing papers only: a plain list, the usual button, no red
    await expect(page.getByRole("button", { name: "Send my form" })).toBeVisible();
    await expect(page.locator(".clash")).toHaveCount(0);

    for (const [box, id] of [
      ["PAN card", "coromandel/pan-card.pdf"],
      ["GST certificate", "coromandel/gst-certificate.pdf"],
      ["Cancelled cheque or bank letter", "coromandel/cheque.pdf"],
    ]) {
      const pdf = await request.get(`/api/samples/file?id=${id}`);
      await page.getByLabel(new RegExp(`: ${box}$`)).setInputFiles({ name: id.split("/")[1], mimeType: "application/pdf", buffer: await pdf.body() });
    }

    const clash = page.locator(".clash");
    await expect(clash).toContainText("Something does not match", { timeout: 60_000 });
    await expect(clash).toContainText("The account number you typed is not the one on your cancelled cheque");
    await expect(clash).not.toContainText(/\d{5,}/); // never the number we read
    await noSidewaysScroll(page);

    // Fixing it clears the note by itself
    await page.getByLabel("Bank account number", { exact: true }).fill("50200048113370");
    await page.getByLabel("Bank account number again").fill("50200048113370");
    await expect(clash).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Send my form" })).toBeVisible();

    // Back to the wrong number, then send anyway
    await page.getByLabel("Bank account number", { exact: true }).fill("50200048113371");
    await page.getByLabel("Bank account number again").fill("50200048113371");
    await page.getByRole("button", { name: "Send anyway" }).click({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Thank you, we have your form" })).toBeVisible({ timeout: 60_000 });
    const code = (await page.getByText(/case V-/).textContent())!.match(/V-[A-Z0-9]+/)![0];

    // Our team sees it in the history, and the run still asks the vendor about the number
    await page.goto(`/?q=${code}`);
    await page.locator("a.rowv").first().click();
    await page.getByRole("navigation", { name: "This vendor" }).getByRole("link", { name: "History" }).click();
    await expect(page.getByText("Sent anyway: before sending, the form showed that check 5 does not match")).toBeVisible({ timeout: 30_000 });
  });
}
