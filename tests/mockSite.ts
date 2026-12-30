import { type Page } from "@playwright/test";

/** 画像の無いページ（synth, meter）では、カードにページの名前が出る */
const BODIES: Record<string, string> = {
  plugin: [
    "## Heading",
    "```linkcard\nurl: https://example.com\nimage: https://example.com/card.png\n```",
    "A **crunchy** [plugin](https://example.com).",
    "![ui](https://example.com/ui.png#w=50&align=center)",
  ].join("\n\n"),
  synth: "A synth without images.\n\n```download\nproduct: boombaby\n```",
  // サイトの中へのカード（url だけ）とリンク、外のサイトへのカードとリンク
  music: [
    "```linkcard\nurl: https://auditive.tokyo/?p=dsp/plugin\n```",
    "```linkcard\nurl: https://auditive.tokyo/?p=dsp/plugin\ntitle: Own title\ndescription: Own text\n```",
    "```linkcard\nurl: https://example.com/post\ntitle: Outside card\n```",
    "```video\nurl: https://youtube.com/shorts/4G1fH4XLiQw?si=abc\ntitle: My Short\n```",
    "[Inside link](/?p=synth) and [outside link](https://example.com/).",
  ].join("\n\n"),
};

const publishedPage = (id: string, title: string) => ({
  id,
  slug: id,
  title,
  status: "PUBLISHED",
  createdAt: "2026-01-01T00:00:00+00:00",
  updatedAt: "2026-01-01T00:00:00+00:00",
});

/** 本番の API の中身に左右されないよう、ページと設定を差し替えて開く */
export async function openSite(page: Page, width: number, path = "/") {
  await page.route("**/contents", (route) =>
    route.fulfill({
      json: [
        publishedPage("hello", "Hello"),
        { ...publishedPage("dsp", "DSP"), isParentMenu: true, children: ["plugin", "synth", "meter"] },
        publishedPage("plugin", "My Plugin"),
        publishedPage("synth", "My Synth"),
        publishedPage("meter", "My Meter"),
        publishedPage("music", "Music"),
      ],
    }),
  );
  await page.route("**/contents/*", (route) => {
    const id = route.request().url().split("/").pop() ?? "";
    return route.fulfill({ contentType: "text/markdown", body: BODIES[id] ?? "" });
  });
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
  await page.goto(path);
}

