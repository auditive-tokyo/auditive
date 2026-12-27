import { test, expect } from "@playwright/test";
import { openSite } from "./mockSite";

test("parent menu opens a carousel of its pages", async ({ page }) => {
  await page.route("https://example.com/ui.png", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>',
    }),
  );
  await openSite(page, 390);
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "DSP" })
    .click();

  await expect(page).toHaveURL(/\?p=dsp$/);
  const carousel = page.getByRole("region", { name: "Pages" });
  const title = carousel.getByRole("heading");
  await expect(title).toHaveText("My Plugin");
  // 本文の最初の画像と段落を使う（リンクカードの画像は使わない）
  await expect(
    carousel
      .getByRole("button", { name: "Open My Plugin" })
      .locator("img")
      .last(),
  ).toHaveAttribute("src", "https://example.com/ui.png");
  await expect(carousel.getByText("A crunchy plugin.")).toBeVisible();

  await carousel.getByRole("button", { name: "Next page" }).click();
  await expect(title).toHaveText("My Synth");
  await expect(
    carousel.getByRole("button", { name: "Open My Synth" }),
  ).toHaveText("My Synth"); // 画像が無いので名前のカード

  // 端まで行ったら反対側に回る
  await carousel.getByRole("button", { name: "Previous page" }).click();
  await carousel.getByRole("button", { name: "Previous page" }).click();
  await expect(title).toHaveText("My Meter");

  await carousel.getByRole("link", { name: "View details" }).click();
  await expect(page).toHaveURL(/\?p=dsp\/meter$/);
  await expect(page.getByRole("heading", { name: "My Meter" })).toBeVisible();
});

test("parent page can be opened by its URL", async ({ page }) => {
  await openSite(page, 1280, "/?p=dsp");
  const carousel = page.getByRole("region", { name: "Pages" });
  await expect(carousel.getByRole("heading")).toHaveText("My Plugin");
  await carousel.getByRole("button", { name: "Open My Plugin" }).click();
  await expect(page).toHaveURL(/\?p=dsp\/plugin$/);
});
