import { test, expect } from "@playwright/test";
import { openSite } from "./mockSite";

test("menu is shown in one row when it fits", async ({ page }) => {
  await openSite(page, 390);
  const nav = page.getByRole("navigation");

  await expect(nav.getByRole("button")).toHaveText([
    "Hello",
    "DSP",
    "Music",
    "Contact",
  ]);
});

test("menu becomes a hamburger when it does not fit", async ({ page }) => {
  await openSite(page, 220);
  const nav = page.getByRole("navigation");

  await expect(nav.getByRole("button")).toHaveCount(1);
  await nav.getByRole("button", { name: "Open menu" }).click();
  await expect(
    nav.getByRole("listitem").filter({ hasText: "Contact" }),
  ).toBeVisible();

  // 画面が広がったら横並びに戻る
  await nav.getByRole("button", { name: "Close menu" }).click();
  await page.setViewportSize({ width: 800, height: 800 });
  await expect(nav.getByRole("button", { name: "Music" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Open menu" })).toHaveCount(0);
});
