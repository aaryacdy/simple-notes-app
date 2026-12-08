import { test, expect } from "@playwright/test";

test.describe("welcome splash", () => {
  test("shows the animated welcome title and covers the Notes page", async ({ page }) => {
    await page.goto("/");
    const splash = page.locator("#splash");
    await expect(splash).toBeVisible();
    await expect(page.locator("#sp-title")).toHaveAttribute("aria-label", "Welcome to my Page");
    await expect(page.locator("#sp-title .l")).toHaveCount(15);
    await expect(page.locator("canvas")).toBeVisible();
    await expect(page.locator(".sp-cta")).toContainText("Click anywhere to enter");
    await expect(page.locator("#sp-eyebrow")).not.toHaveText("");
    // the splash locks scrolling until the visitor enters
    await expect(page.locator("body")).toHaveClass(/splash-open/);
  });

  test("the AI status line types text", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#sp-term-text")).not.toHaveText("", { timeout: 5000 });
  });

  test("clicking anywhere opens the Notes page", async ({ page }) => {
    await page.goto("/");
    await page.mouse.click(300, 250);
    await expect(page.locator("#splash")).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator("body")).not.toHaveClass(/splash-open/);
    await expect(page.getByRole("heading", { name: "New note" })).toBeVisible();
    await expect(page.locator("#title")).toBeFocused();
  });

  test("Enter key also opens the Notes page", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Enter");
    await expect(page.locator("#splash")).toHaveCount(0, { timeout: 8000 });
  });
});
