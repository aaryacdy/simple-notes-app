import { expect, Page, APIRequestContext } from "@playwright/test";

/** Opens the Notes page and clicks through the welcome splash. */
export async function openNotes(page: Page) {
  await page.goto("/");
  await page.locator("#splash").click({ position: { x: 200, y: 200 } });
  await expect(page.locator("#splash")).toHaveCount(0, { timeout: 8000 });
}

export async function openTasks(page: Page) {
  await page.goto("/tasks.html");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
}

/** A title that is unique per run, so tests never collide with leftover data. */
export const unique = (label: string) => `${label} ${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

export async function uploadsEnabled(request: APIRequestContext): Promise<boolean> {
  const info = await (await request.get("/api/info")).json();
  return info.uploadsEnabled === true;
}
