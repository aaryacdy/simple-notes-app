import { test, expect } from "@playwright/test";
import { openTasks, unique } from "./helpers";

test.describe("tasks page", () => {
  test("is reachable from the Notes page nav and back", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Enter");
    await page.getByRole("link", { name: "Tasks", exact: true }).click();
    await expect(page).toHaveURL(/tasks\.html$/);
    await page.getByRole("link", { name: "Notes", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("create, edit, advance status and delete a task", async ({ page }) => {
    const title = unique("E2E task");
    await openTasks(page);

    await page.fill("#title", title);
    await page.fill("#description", "from playwright");
    await page.selectOption("#priority", "HIGH");
    await page.fill("#dueDate", "2099-01-31");
    await page.click("#save-btn");
    await expect(page.locator("#message")).toContainText("Task added");

    const card = page.locator("li.task", { hasText: title });
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/p-HIGH/);
    await expect(card.locator(".b-status")).toHaveText("To do");
    await expect(card.locator(".b-due")).toContainText("2099-01-31");
    await expect(card.locator(".b-due")).not.toContainText("overdue");

    await card.getByRole("button", { name: "Edit" }).click();
    await expect(page.locator("#form-title")).toHaveText("Edit task");
    await page.fill("#title", title + " v2");
    await page.selectOption("#priority", "LOW");
    await page.click("#save-btn");
    const edited = page.locator("li.task", { hasText: title + " v2" });
    await expect(edited).toHaveClass(/p-LOW/);

    await edited.getByRole("button", { name: /In progress/ }).click();
    await expect(edited.locator(".b-status")).toHaveText("In progress");
    await edited.getByRole("button", { name: /Done/ }).click();
    await expect(edited.locator(".b-status")).toHaveText("Done");
    await expect(edited).toHaveClass(/is-done/);

    page.once("dialog", (d) => d.accept());
    await edited.getByRole("button", { name: "Delete" }).click();
    await expect(page.locator("#message")).toContainText("Task deleted");
    await expect(page.locator("li.task", { hasText: title })).toHaveCount(0);
  });

  test("past-due tasks are flagged overdue", async ({ page }) => {
    const title = unique("Late task");
    await openTasks(page);
    await page.fill("#title", title);
    await page.fill("#dueDate", "2000-01-01");
    await page.click("#save-btn");
    const card = page.locator("li.task", { hasText: title });
    await expect(card.locator(".b-due")).toContainText("overdue");
    page.once("dialog", (d) => d.accept());
    await card.getByRole("button", { name: "Delete" }).click();
  });

  test("status filter tabs only show matching tasks", async ({ page }) => {
    const title = unique("Filter task");
    await openTasks(page);
    await page.fill("#title", title);
    await page.selectOption("#status", "DONE");
    await page.click("#save-btn");
    await expect(page.locator("li.task", { hasText: title })).toBeVisible();

    await page.getByRole("button", { name: "To do", exact: true }).click();
    await expect(page.locator("li.task", { hasText: title })).toHaveCount(0);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const card = page.locator("li.task", { hasText: title });
    await expect(card).toBeVisible();

    page.once("dialog", (d) => d.accept());
    await card.getByRole("button", { name: "Delete" }).click();
    await expect(card).toHaveCount(0);
  });

  test("an empty title shows the server message", async ({ page }) => {
    await openTasks(page);
    await page.fill("#title", "  ");
    await page.click("#save-btn");
    await expect(page.locator("#message")).toContainText("title");
  });
});
