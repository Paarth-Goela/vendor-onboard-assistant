import { expect, type APIRequestContext, type Page } from "@playwright/test";

export async function fresh(request: APIRequestContext) {
  // Saved readings, so the tests do not depend on Gemini being free. The screen says "Saved reading".
  expect((await request.post("/api/lab", { data: { action: "mode", mode: "saved" } })).ok()).toBeTruthy();
  expect((await request.post("/api/lab", { data: { action: "hide-samples", hide: false } })).ok()).toBeTruthy();
  expect((await request.post("/api/reset", { data: { confirm: "RESET" } })).ok()).toBeTruthy();
}

export async function runSample(page: Page, title: string) {
  await page.goto("/lab");
  await page.locator(".tile", { has: page.getByRole("heading", { name: title, exact: true }) }).getByRole("button", { name: "Run this sample" }).click();
  await page.waitForURL(/\/vendor\//);
}

export async function noSidewaysScroll(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra).toBeLessThanOrEqual(0);
}
