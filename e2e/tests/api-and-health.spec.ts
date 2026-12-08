import { test, expect } from "@playwright/test";

test.describe("static files and endpoints", () => {
  for (const path of ["/", "/tasks.html", "/app.js", "/tasks.js", "/app.css", "/fx.css", "/splash.css", "/splash.js"]) {
    test(`serves ${path}`, async ({ request }) => {
      expect((await request.get(path)).status()).toBe(200);
    });
  }

  test("health is UP", async ({ request }) => {
    const body = await (await request.get("/actuator/health")).json();
    expect(body.status).toBe("UP");
  });

  test("info describes the environment", async ({ request }) => {
    const info = await (await request.get("/api/info")).json();
    expect(info.app).toBe("notes-app");
    expect(typeof info.uploadsEnabled).toBe("boolean");
  });

  test("unknown task and note return 404 problem+json", async ({ request }) => {
    for (const path of ["/api/tasks/999999999", "/api/notes/999999999"]) {
      const res = await request.get(path);
      expect(res.status()).toBe(404);
      expect(res.headers()["content-type"]).toContain("problem+json");
    }
  });

  test("a bad status value is a 400", async ({ request }) => {
    const res = await request.post("/api/tasks", { data: { title: "x", status: "NOPE" } });
    expect(res.status()).toBe(400);
  });
});
