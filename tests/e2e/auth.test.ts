import { expect, test } from "@playwright/test";

test.describe("Guest access", () => {
  test("visitor lands in a chat session without logging in", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("multimodal-input")).toBeVisible();
  });

  test("login page explains when local admin is disabled", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText(/未开放|not enabled/i)).toBeVisible();
  });
});
