import { defineConfig, devices } from "@playwright/test";

// The app must already be running. Point the tests at it with BASE_URL, e.g.
//   BASE_URL=http://localhost:8050 npm test        (local)
//   BASE_URL=http://<ec2-public-dns>:8050 npm test (deployed)
export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,       // tests share one database
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:8050",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
