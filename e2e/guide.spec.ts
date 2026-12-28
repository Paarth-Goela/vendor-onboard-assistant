import { expect, test } from "@playwright/test";
import { PHOTO_JPEGS } from "../lib/samples/photos.generated";
import { fresh, noSidewaysScroll } from "./helpers";

/** The form guide: plain code shows the next step, and says at once when a paper is blurry or the wrong one. */
const photo = (id: string) => ({ name: id.split("/").pop()!, mimeType: "image/jpeg", buffer: Buffer.from(PHOTO_JPEGS[id], "base64") });

for (const [label, size] of [
  ["laptop", { width: 1280, height: 900 }],
  ["phone", { width: 375, height: 800 }],
] as const) {
  test(`the guide leads the vendor and catches a blurry photo and a wrong paper, at ${label} width`, async ({ page, request }) => {
    await fresh(request);
    await page.setViewportSize(size);
    await page.goto("/form");
    const guide = page.getByRole("complementary", { name: "Form guide" });
    const next = guide.getByRole("status");

    await expect(next).toContainText("Type your company's legal name");
    await page.getByLabel("Your company's legal name").fill("Coromandel Tiles Pvt Ltd");
    await expect(next).toContainText("Choose which country your company is in.");
    await page.getByLabel("Which country is your company in?").selectOption("India");
    await page.getByLabel("Which office will we pay?").selectOption("India");
    await page.getByLabel("What type of company are you?").selectOption("Private limited");
    await page.getByLabel("Part of a group of companies?").selectOption("No");
    await expect(next).toContainText("Type your bank account number twice");
    await page.getByLabel("Bank account number", { exact: true }).fill("50200048113370");
    await page.getByLabel("Bank account number again").fill("50200048113370");
    await expect(next).toContainText("Add your PAN card.");

    // A blurry photo: the guide says so at once, with the three tips, before any AI is asked
    await page.getByLabel(/: PAN card$/).setInputFiles(photo("coromandel/pan-card-photo-blurry.jpg"));
    await expect(guide.getByText("Your PAN card: This photo looks blurry.", { exact: false })).toBeVisible();
    await expect(guide.getByText("Lay the paper flat on a table.")).toBeVisible();
    await expect(next).toContainText("Retake the photo of your PAN card, or use it anyway.");

    // A sharp one: read, and the guide moves on
    await page.getByLabel(/: PAN card$/).setInputFiles(photo("coromandel/pan-card-photo.jpg"));
    await expect(guide.getByText("We read your PAN card.", { exact: false })).toBeVisible();
    await expect(next).toContainText("Add your GST certificate.");

    // A brochure in the GST box: pointed out before sending
    const brochure = await request.get("/api/samples/file?id=faulty/brochure.pdf");
    await page.getByLabel(/: GST certificate$/).setInputFiles({ name: "brochure.pdf", mimeType: "application/pdf", buffer: await brochure.body() });
    await expect(guide.getByText('The file in "GST certificate" looks like a different paper', { exact: false })).toBeVisible();
    await expect(next).toContainText("Add your GST certificate. The file you added looks like a different paper.");

    // The guide never repeats a number
    await expect(guide).not.toContainText(/\d{5,}/);
    await noSidewaysScroll(page);
  });
}
