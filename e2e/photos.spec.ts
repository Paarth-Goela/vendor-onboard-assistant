import { expect, test, type Page } from "@playwright/test";
import { PHOTO_JPEGS } from "../lib/samples/photos.generated";
import { fresh, noSidewaysScroll } from "./helpers";

/** Step 10b. The browser's sharpness check catches the blurry, dark and cut-off sample photos, and passes the sharp ones. */

const file = (id: string) => ({ name: id.split("/").pop()!, mimeType: "image/jpeg", buffer: Buffer.from(PHOTO_JPEGS[id], "base64") });

async function addPhoto(page: Page, box: string, id: string) {
  await page.getByLabel(new RegExp(`: ${box}$`)).setInputFiles(file(id));
}

for (const [label, size] of [
  ["laptop", { width: 1280, height: 900 }],
  ["phone", { width: 375, height: 800 }],
] as const) {
  test(`sharpness check at ${label} width`, async ({ page, request }) => {
    await fresh(request);
    await page.setViewportSize(size);
    await page.goto("/form");
    await page.getByLabel("Which country is your company in?").selectOption("India");
    await page.getByLabel("Which office will we pay?").selectOption("India");
    const pan = page.locator(".slot", { hasText: "PAN card" });
    const bank = page.locator(".slot", { hasText: "Cancelled cheque or bank letter" });

    // Blurry: pointed out at once with the three tips, and nothing is read
    await addPhoto(page, "PAN card", "coromandel/pan-card-photo-blurry.jpg");
    await expect(pan.getByText("This photo looks blurry.")).toBeVisible();
    for (const tip of ["Lay the paper flat on a table.", "Use good light, with no shadow or glare.", "Fit the whole page in the frame."]) {
      await expect(pan.getByText(tip)).toBeVisible();
    }
    await expect(pan.getByText("Read from your paper")).toHaveCount(0);
    await noSidewaysScroll(page);

    // A sharp one after: no warning, and it is read
    await addPhoto(page, "PAN card", "coromandel/pan-card-photo.jpg");
    await expect(pan.getByText(/Read from your paper/)).toBeVisible();
    await expect(pan.getByText("This photo looks blurry.")).toHaveCount(0);

    // Dark and cut off are caught too, and a sharp cheque photo is not
    await addPhoto(page, "Cancelled cheque or bank letter", "coromandel/cheque-photo-dark.jpg");
    await expect(bank.getByText("This photo looks too dark.")).toBeVisible();
    await addPhoto(page, "Cancelled cheque or bank letter", "coromandel/cheque-photo-cut-off.jpg");
    await expect(bank.getByText("Part of the page looks cut off.")).toBeVisible();
    await addPhoto(page, "Cancelled cheque or bank letter", "coromandel/cheque-photo.jpg");
    await expect(bank.getByText(/Read from your paper/)).toBeVisible();
    await expect(bank.locator(".warn")).toHaveCount(0);
  });
}

test("a blurry photo can still be sent anyway, and check 3 names the unclear fields", async ({ page, request }) => {
  await fresh(request);
  await page.goto("/form");
  await page.getByLabel("Which country is your company in?").selectOption("India");
  await page.getByLabel("Which office will we pay?").selectOption("India");
  const pan = page.locator(".slot", { hasText: "PAN card" });
  await addPhoto(page, "PAN card", "coromandel/pan-card-photo-blurry.jpg");
  await pan.getByRole("button", { name: "Use this photo anyway" }).click();
  await expect(pan.getByText("We could not read this clearly. Please add a sharper copy.")).toBeVisible();
  await expect(page.getByText("We could not read the name and PAN on your PAN card. Please send a clearer copy.")).toBeVisible();
});
