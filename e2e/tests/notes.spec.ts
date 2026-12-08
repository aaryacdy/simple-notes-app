import { test, expect } from "@playwright/test";
import { openNotes, unique, uploadsEnabled } from "./helpers";

test.describe("notes page", () => {
  test("shows environment info chips and a nav bar", async ({ page }) => {
    await openNotes(page);
    await expect(page.locator("#info-host")).not.toHaveText("…");
    await expect(page.locator("#info-db")).toContainText("PostgreSQL");
    await expect(page.getByRole("link", { name: "Tasks", exact: true })).toHaveAttribute("href", "/tasks.html");
  });

  test("create, edit and delete a note", async ({ page }) => {
    const title = unique("E2E note");
    await openNotes(page);

    await page.fill("#title", title);
    await page.fill("#content", "created by playwright");
    await expect(page.locator("#counter")).toHaveText("21 / 5000");
    await page.click("#save-btn");
    await expect(page.locator("#message")).toContainText("Note added");
    const card = page.locator("li.note", { hasText: title });
    await expect(card).toBeVisible();
    await expect(card.locator(".note-content")).toHaveText("created by playwright");

    await card.getByRole("button", { name: "Edit" }).click();
    await expect(page.locator("#form-title")).toHaveText("Edit note");
    await expect(page.locator("#title")).toHaveValue(title);
    await page.fill("#title", title + " edited");
    await page.click("#save-btn");
    await expect(page.locator("#message")).toContainText("Note updated");
    const edited = page.locator("li.note", { hasText: title + " edited" });
    await expect(edited).toBeVisible();

    page.once("dialog", (d) => d.accept());
    await edited.getByRole("button", { name: "Delete" }).click();
    await expect(page.locator("#message")).toContainText("Note deleted");
    await expect(page.locator("li.note", { hasText: title })).toHaveCount(0);
  });

  test("Ctrl+Enter saves and Escape cancels an edit", async ({ page }) => {
    const title = unique("Keyboard note");
    await openNotes(page);
    await page.fill("#title", title);
    await page.locator("#content").press("Control+Enter");
    await expect(page.locator("li.note", { hasText: title })).toBeVisible();

    await page.locator("li.note", { hasText: title }).getByRole("button", { name: "Edit" }).click();
    await page.locator("#title").press("Escape");
    await expect(page.locator("#form-title")).toHaveText("New note");

    page.once("dialog", (d) => d.accept());
    await page.locator("li.note", { hasText: title }).getByRole("button", { name: "Delete" }).click();
    await expect(page.locator("li.note", { hasText: title })).toHaveCount(0);
  });

  test("a whitespace-only title shows the server validation message", async ({ page }) => {
    await openNotes(page);
    await page.fill("#title", "   ");
    await page.click("#save-btn");
    // whitespace passes the HTML 'required' check, so the API's validation message is shown
    await expect(page.locator("#message")).toContainText("title");
  });

  test("user text is escaped, never rendered as HTML", async ({ page }) => {
    const title = unique("<b>bold</b>");
    await openNotes(page);
    await page.fill("#title", title);
    await page.click("#save-btn");
    const card = page.locator("li.note", { hasText: title });
    await expect(card.locator("b")).toHaveCount(0);
    page.once("dialog", (d) => d.accept());
    await card.getByRole("button", { name: "Delete" }).click();
    await expect(card).toHaveCount(0);
  });

  test("attach and download a file (needs S3)", async ({ page, request }) => {
    test.skip(!(await uploadsEnabled(request)), "uploads are disabled: S3_BUCKET is not set");
    const title = unique("File note");
    await openNotes(page);
    await page.fill("#title", title);
    await page.click("#save-btn");
    const card = page.locator("li.note", { hasText: title });
    await card.locator("input.file").setInputFiles({ name: "hello.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
    await expect(page.locator("#message")).toContainText("File uploaded");
    await expect(card.locator(".attachment")).toContainText("hello.txt");
    await expect(card.getByRole("button", { name: "Download" })).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await card.getByRole("button", { name: "Delete" }).click();
    await expect(card).toHaveCount(0);
  });

  test("upload control is disabled when S3 is off", async ({ page, request }) => {
    test.skip(await uploadsEnabled(request), "uploads are enabled");
    const title = unique("No S3 note");
    await openNotes(page);
    await expect(page.locator("#upload-hint")).toBeVisible();
    await page.fill("#title", title);
    await page.click("#save-btn");
    const card = page.locator("li.note", { hasText: title });
    await expect(card.locator("input.file")).toBeDisabled();
    page.once("dialog", (d) => d.accept());
    await card.getByRole("button", { name: "Delete" }).click();
  });
});
