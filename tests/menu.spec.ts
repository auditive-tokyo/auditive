import { test, expect, type Page } from "@playwright/test";

const publishedPage = (id: string, title: string) => ({
  id,
  slug: id,
  title,
  status: "PUBLISHED",
  createdAt: "2026-01-01T00:00:00+00:00",
  updatedAt: "2026-01-01T00:00:00+00:00",
});

// 本番の API の中身に左右されないよう、ページ一覧と設定を差し替える
async function openSite(page: Page, width: number) {
  await page.route("**/contents", (route) =>
    route.fulfill({
      json: [
        publishedPage("hello", "Hello"),
        { ...publishedPage("dsp", "DSP"), isParentMenu: true, children: ["plugin"] },
        publishedPage("plugin", "My Plugin"),
        publishedPage("music", "Music"),
      ],
    }),
  );
  await page.route("**/site-config", (route) =>
    route.fulfill({
      json: {
        id: "siteConfig",
        defaultPageId: "contact",
        menuOrder: ["hello", "dsp", "music"],
      },
    }),
  );
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/");
}

test("menu is shown in one row when it fits", async ({ page }) => {
  await openSite(page, 390);
  const nav = page.getByRole("navigation");

  await expect(nav.getByRole("button")).toHaveText([
    "Hello",
    "DSP",
    "Music",
    "Contact",
  ]);

  // 親メニューを押すと子ページが出て、Esc で閉じる
  await nav.getByRole("button", { name: "DSP" }).click();
  await expect(nav.getByRole("button", { name: "My Plugin" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav.getByRole("button", { name: "My Plugin" })).toHaveCount(0);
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
