import { test, expect, type Page } from "@playwright/test";
import { openSite } from "./mockSite";

const TOKEN = "x".repeat(43);
const PKG = "https://downloads.example.com/BoomBaby.pkg";

/** API の代わり。送られた本文を記録する。`replies` で応答を差し替える */
async function mockDownloads(
  page: Page,
  replies: Record<string, { status: number; json: object }> = {},
) {
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  await page.route(/\/downloads(\/\w+)?$/, (route) => {
    const path = /\/downloads(\/\w+)?$/.exec(route.request().url())?.[1] ?? "";
    requests.push({ path, body: route.request().postDataJSON() });
    const defaults: Record<string, object> = {
      "": { token: TOKEN },
      "/info": { version: "0.9.2-beta", size: 5104090, minMacos: "11.0", arch: "arm64" },
      "/link": { url: PKG },
      "/news": { product: "boombaby" },
    };
    return route.fulfill(replies[path] ?? { status: 200, json: defaults[path] });
  });
  await page.route(PKG, (route) =>
    route.fulfill({
      headers: { "Content-Disposition": 'attachment; filename="BoomBaby.pkg"' },
      body: "pkg",
    }),
  );
  return requests;
}

test("register on the product page, then download", async ({ page }) => {
  const requests = await mockDownloads(page);
  await openSite(page, 390, "/?p=synth");
  await page.getByLabel("Email", { exact: true }).fill("someone@example.com");
  const news = page.getByRole("checkbox");
  await expect(news).not.toBeChecked();
  await page.getByRole("button", { name: "Get the download" }).click();

  await expect(page).toHaveURL(/\/\?p=download$/);
  expect(requests[0].body).toEqual({
    product: "boombaby",
    email: "someone@example.com",
    news: false,
  });
  await expect(
    page.getByText("Version 0.9.2-beta · 5.1 MB · macOS 11 or later · Apple Silicon"),
  ).toBeVisible();
  await expect(page.getByText("someone@example.com")).toHaveCount(0);

  // WebKit は差し替えた応答をダウンロードにしないので、取りに行くところまでを見る
  const download = page.waitForRequest(PKG);
  await page.getByRole("button", { name: "Download BoomBaby" }).click();
  await download;
  expect(requests[requests.length - 1]).toEqual({
    path: "/link",
    body: { token: TOKEN },
  });
});

test("link in the mail opens the page and the token leaves the URL", async ({
  page,
}) => {
  const requests = await mockDownloads(page);
  await openSite(page, 1280, `/?p=download#t=boombaby.${TOKEN}`);
  await expect(
    page.getByRole("button", { name: "Download BoomBaby" }),
  ).toBeEnabled();
  await expect(page).toHaveURL(/\/\?p=download$/);
  expect(requests[0].body).toEqual({ token: TOKEN });

  // Google アナリティクスが読むより前に消えている
  const seen = await page.evaluate(() => {
    const entries = JSON.stringify((globalThis as unknown as { dataLayer: unknown }).dataLayer);
    return entries + location.href;
  });
  expect(seen).not.toContain(TOKEN);

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Download BoomBaby" }),
  ).toBeEnabled();
});

test("expired link leads to the form", async ({ page }) => {
  await mockDownloads(page, {
    "/info": { status: 404, json: { code: "invalid_token" } },
  });
  await openSite(page, 390, `/?p=download#t=boombaby.${TOKEN}`);
  await expect(page.getByText("This link has expired")).toBeVisible();
  await expect(page.getByRole("form", { name: "Download BoomBaby" })).toBeVisible();
});

test("news is confirmed only by the button", async ({ page }) => {
  const requests = await mockDownloads(page);
  await openSite(page, 390, `/?p=download#news=boombaby.${TOKEN}`);
  const button = page.getByRole("button", { name: "Yes, email me" });
  await expect(button).toBeVisible();
  expect(requests).toHaveLength(0);
  await button.click();
  await expect(page.getByRole("status")).toContainText("Thanks!");
  expect(requests).toEqual([{ path: "/news", body: { token: TOKEN } }]);
});

test("form shows why it failed", async ({ page }) => {
  await mockDownloads(page, { "": { status: 429, json: { code: "rate_limited" } } });
  await openSite(page, 390, "/?p=download");
  // 製品を指定せずに開くと、全製品のフォームが並ぶ
  const form = page.getByRole("form", { name: "Download BoomBaby" });
  await form.getByLabel("Email", { exact: true }).fill("someone@example.com");
  await form.getByRole("button", { name: "Get the download" }).click();
  await expect(form.getByRole("alert")).toContainText("Too many requests");
});

test("privacy policy opens from the footer", async ({ page }) => {
  await openSite(page, 390);
  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Privacy Policy" })
    .click();
  await expect(page).toHaveURL(/\?p=privacy$/);
  await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
  await expect(page.getByText("up to 35 days")).toBeVisible();
});
