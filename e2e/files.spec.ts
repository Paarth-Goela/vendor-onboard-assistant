import { expect, test } from "@playwright/test";
import { fresh, runSample } from "./helpers";

/** Step 10c. Files are kept with their vendor, by kind and date, and a person can delete one with a reason. */
test("a kept file can be viewed and downloaded, and deleted with a reason: the file goes, its row and history stay", async ({ page, request }) => {
  await fresh(request);
  await runSample(page, "Indian normal vendor");
  await expect(page.getByRole("heading", { name: "Everything agrees. Ready to approve" })).toBeVisible();

  await page.getByRole("link", { name: "Papers" }).click(); // the Papers tab shows them open
  const papers = page.locator("details#papers");
  for (const kind of ["PAN card", "GST certificate", "Bank proof"]) await expect(papers.getByRole("heading", { name: kind })).toBeVisible();

  const pan = papers.locator(".filegroup", { has: page.getByRole("heading", { name: "PAN card" }) });
  const view = await pan.getByRole("link", { name: "View" }).getAttribute("href");
  expect((await request.get(view!)).status()).toBe(200);
  const dl = await request.get(`${view}?download=1`);
  expect(dl.headers()["content-disposition"]).toMatch(/^attachment/);

  // No reason, no delete
  await pan.getByRole("button", { name: "Delete" }).click();
  await pan.getByRole("button", { name: "Delete the file" }).click();
  await expect(pan.getByText("Type a reason first. It is saved in the history.")).toBeVisible();
  expect((await request.get(view!)).status()).toBe(200);

  await pan.getByLabel(/Why delete this file\?/).fill("Sent by mistake, test of the delete button");
  await pan.getByRole("button", { name: "Delete the file" }).click();
  await expect(pan.getByText(/File deleted by a person on .*Reason: Sent by mistake, test of the delete button/)).toBeVisible();
  // The row and what was read from it stay
  await expect(pan.getByText("AAECC6142P")).toBeVisible();
  // The file is gone
  const gone = await request.get(view!);
  expect(gone.status()).toBe(410);
  expect(await gone.text()).toContain("Sent by mistake");
  // The history says so
  await page.getByRole("link", { name: "History" }).click(); // the History tab shows it open
  await expect(page.getByText(/Deleted the file "pan-card.pdf": Sent by mistake/)).toBeVisible();
  // Deleting a file changes no check: it is still ready to approve
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByRole("heading", { name: "Everything agrees. Ready to approve" })).toBeVisible();
});
