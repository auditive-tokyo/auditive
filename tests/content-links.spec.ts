import { test, expect } from "@playwright/test";
import { openSite } from "./mockSite";

test.beforeEach(async ({ page }) => {
  await page.route("https://example.com/ui.png", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>',
    }),
  );
  await openSite(page, 390, "/?p=music");
});

test("card of an own page is filled in from that page", async ({ page }) => {
  const card = page.getByRole("link", { name: "My Plugin" });
  await expect(card).toContainText("A crunchy plugin.");
  await expect(card.locator("img")).toHaveAttribute(
    "src",
    "https://example.com/ui.png",
  );

  // 書いてある項目はそのまま使い、無い画像だけを補う
  const ownText = page.getByRole("link", { name: "Own title" });
  await expect(ownText).toContainText("Own text");
  await expect(ownText.locator("img")).toHaveAttribute(
    "src",
    "https://example.com/ui.png",
  );

  await expect(
    page.getByRole("link", { name: "Outside card" }).locator("img"),
  ).toHaveCount(0);
});

test("links inside the site open in the same tab without a reload", async ({
  page,
  context,
}) => {
  await page.evaluate(() => document.body.setAttribute("data-kept", ""));

  await page.getByRole("link", { name: "My Plugin" }).click();
  await expect(page).toHaveURL(/localhost:5173\/\?p=dsp\/plugin$/);
  await expect(page.getByRole("heading", { name: "My Plugin" })).toBeVisible();

  await page.goBack();
  await page.getByRole("link", { name: "Inside link" }).click();
  await expect(page).toHaveURL(/\?p=dsp\/synth$/);
  await expect(page.getByRole("heading", { name: "My Synth" })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await expect(page.locator("body[data-kept]")).toHaveCount(1);
  expect(context.pages()).toHaveLength(1);
});

test("links to other sites open in a new tab", async ({ page }) => {
  for (const name of ["Outside card", "outside link"]) {
    await expect(page.getByRole("link", { name })).toHaveAttribute(
      "target",
      "_blank",
    );
  }
});

test("video loads the player only after it is clicked", async ({ page }) => {
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "player" }),
  );
  await expect(page.locator("iframe")).toHaveCount(0);

  await page.getByRole("button", { name: "Play My Short" }).click();
  await expect(page.locator("iframe")).toHaveAttribute(
    "src",
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/4G1fH4XLiQw\?/,
  );
  // CSP に止められずに読み込めている
  await expect(
    page.frameLocator("iframe").getByText("player"),
  ).toBeVisible();
});
