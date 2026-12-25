import { test, expect } from "../playwright-fixture";
import { TEST_EMAIL, TEST_PASSWORD, mockSupabase } from "./support/supabaseMock";

// The public site must read as an anonymous visitor even when the same browser
// is signed in to the admin: an expired admin session used to make Supabase
// refuse every public read (401) and the events disappeared.
test("public pages read events without the admin login", async ({ page }) => {
  await mockSupabase(page, "ok", { role: "editor" });
  // Like Supabase with an expired login: any read sent with a user token is refused.
  await page.route("**/rest/v1/events**", async (route) => {
    const headers = route.request().headers();
    if (headers.authorization !== `Bearer ${headers.apikey}`) {
      return route.fulfill({ status: 401, json: { message: "JWT expired" } });
    }
    return route.fallback();
  });

  await page.goto("/admin/login");
  await page.getByLabel(/^(Email|Parolă)$/).first().fill(TEST_EMAIL);
  await page.locator("#password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Intră în cont" }).click();
  await expect(page.getByRole("heading", { name: "Evenimentele mele" })).toBeVisible();

  await page.goto("/events");
  await expect(page.getByText("Milonga de toamnă")).toBeVisible();

  await page.goto("/");
  await expect(page.getByTestId("event-grid")).toBeVisible();
});
