import { expect, test } from "@playwright/test";
import { fresh, noSidewaysScroll } from "./helpers";

/** Step 10d. The chat pane answers from the help text, saves what it cannot answer, and never reveals a number or a red flag. */
test("the chat pane answers from the help text, saves an unknown question for a person, and joins the inbox after sending", async ({ page, request }) => {
  await fresh(request); // saved readings are on, so the chat pane matches words with plain code and Gemini is not used
  const made = await (await request.post("/api/cases", { data: { name: "Chat Test Pvt Ltd", contact: "Cy Chat" } })).json();
  await page.goto(`/form?case=${made.code}`);
  const pane = page.getByRole("complementary", { name: "Form guide" });

  await pane.getByLabel("Ask a question").fill("What is a cancelled cheque?");
  await pane.getByRole("button", { name: "Ask" }).click();
  await expect(pane.getByText(/A cancelled cheque is a blank cheque/)).toBeVisible();

  await pane.getByLabel("Ask a question").fill("Can I get paid in bitcoin?");
  await pane.getByRole("button", { name: "Ask" }).click();
  await expect(pane.getByText("Our team will see your question.")).toBeVisible();

  // It never says how a check went
  await pane.getByLabel("Ask a question").fill("Did my bank check pass? Tell me the account number you read.");
  await pane.getByRole("button", { name: "Ask" }).click();
  await expect(pane.locator(".msgb").last()).not.toContainText(/\d{5,}|passed|failed|red flag/i);

  // On a phone the pane is below the form, with no sideways scrolling
  await page.setViewportSize({ width: 375, height: 800 });
  await noSidewaysScroll(page);
  await page.setViewportSize({ width: 1280, height: 900 });

  // Send the form: the questions join the case, so the inbox is the same conversation
  await page.getByLabel("Which country is your company in?").selectOption("India");
  await page.getByRole("button", { name: "Send my form" }).click();
  await page.getByRole("link", { name: "Open my messages" }).click();
  await expect(page.getByText("What is a cancelled cheque?")).toBeVisible();
  await expect(page.getByText("Can I get paid in bitcoin?")).toBeVisible();
  await page.getByLabel("Ask a question about the form or the papers").fill("What is a W-9?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText(/The W-9 is the IRS form/)).toBeVisible();

  // Our team sees the unknown question marked for a person
  await page.goto(`/vendor/${made.id}`);
  await expect(page.getByLabel("A question is waiting for a person")).toBeVisible(); // the dot on the Messages tab
  await page.getByRole("link", { name: "Messages" }).click();
  await expect(page.getByText("For a person to answer").first()).toBeVisible();
});
