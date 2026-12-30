// サイトマップ（sitemap.xml）を、公開 API のページ一覧から作る。
//
//   node scripts/generate-sitemap.ts <API のベース URL> <出力先>
//
// Node 22.18 以上（型を取り除いてそのまま実行する）。npm のパッケージは使わない。
// 使うところは2つ:
//   - 本番へのデプロイ（deploy.yml）: ビルドのあとに dist/sitemap.xml を作る
//   - 毎日の定期実行（sitemap.yml）: ページの追加・編集はデプロイなしで本番に出るので、
//     作り直して gh-pages の sitemap.xml が変わっていれば commit する
//
// URL の組み立ては画面と同じ src/lib/pagePath.ts を使う（規則を増やさない）。

import { writeFileSync } from "node:fs";
import {
  buildPageIndex,
  pagePath,
  pageQuery,
  parentMenuChildren,
} from "../src/lib/pagePath.ts";
import type { Content, SiteConfig } from "../src/types/index.ts";

const SITE = "https://auditive.tokyo";

// ページ一覧に載らない、メニューから開けるページ
const STATIC_PAGES = ["contact", "privacy"];

interface SitemapEntry {
  loc: string;
  lastmod?: string;
}

const [apiBase, outFile] = process.argv.slice(2);
if (!apiBase || !outFile) {
  console.error("usage: node scripts/generate-sitemap.ts <api-base-url> <out-file>");
  process.exit(1);
}

const getJson = async <T>(path: string): Promise<T> => {
  const base = apiBase.endsWith("/") ? apiBase : apiBase + "/";
  const url = base + path;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
  return (await res.json()) as T;
};

const escapeXml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

/** 日付だけにする（時刻まで入れると、毎回の差分が増えるだけで役に立たない）。 */
const dateOnly = (iso?: string): string | undefined => iso?.slice(0, 10);

// 公開一覧（contents-list.json）は公開中のページだけを載せている
const contents = await getJson<Content[]>("contents");
// 設定がまだ一度も保存されていなければ 404 になる。そのときはデフォルトのページなし
const config = await getJson<SiteConfig>("site-config").catch(() => null);
const defaultId = config?.defaultPageId;
const index = buildPageIndex(contents);

const entries: SitemapEntry[] = [];
for (const content of contents) {
  if (content.id === defaultId) continue; // トップ（/）として下で足す
  // 親メニューは子ページの一覧になる。公開中の子が無ければ中身が無いので載せない
  const children = parentMenuChildren(content);
  if (children && !children.some((id) => index.byId.has(id))) continue;
  entries.push({
    loc: `${SITE}/${pageQuery(pagePath(content.id, index))}`,
    lastmod: dateOnly(content.updatedAt),
  });
}
for (const page of STATIC_PAGES) {
  if (page !== defaultId) entries.push({ loc: `${SITE}/${pageQuery(page)}` });
}
// 並びを決めておく（内容が変わったときだけ差分が出るように）
entries.sort((a, b) => a.loc.localeCompare(b.loc));
entries.unshift({
  loc: `${SITE}/`,
  lastmod: dateOnly(defaultId ? index.byId.get(defaultId)?.updatedAt : undefined),
});

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...entries.map((e) =>
    [
      "  <url>",
      `    <loc>${escapeXml(e.loc)}</loc>`,
      ...(e.lastmod ? [`    <lastmod>${e.lastmod}</lastmod>`] : []),
      "  </url>",
    ].join("\n"),
  ),
  "</urlset>",
  "",
].join("\n");

writeFileSync(outFile, xml);
console.log(`Wrote ${entries.length} URLs to ${outFile}`);
