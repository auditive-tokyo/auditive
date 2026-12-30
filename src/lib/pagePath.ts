// `import type` にしておく。サイトマップのスクリプト（scripts/generate-sitemap.ts）が
// このファイルを Node でそのまま読むので、型だけの import が実行時に残ると失敗する
import type { Content } from "@/types";

// ページの URL は `/?p=<親メニューの slug>/<slug>`（親が無ければ `/?p=<slug>`）。
//
// パス（`/vst/bass-splitter`）にしないのは GitHub Pages のため。サーバー側で
// 振り分けられないので直接開くと 404 になり、404.html で逃がしても HTTP の
// ステータスが 404 のままで Google に登録されない。クエリなら `index.html` が
// 200 で返る。ハッシュ（`#...`）は Google が別のページとして扱わない。
//
// ページの特定は**最後の区切りだけ**で行う。親メニューを組み替えたり親の slug を
// 変えたりしても、古いリンクが開ける（開いたあと正しい URL に書き換える）。
// そのため slug はサイト全体で一意。規則は Lambda（content_crud/app.py）と同じ。

export const SLUG_MAX_LENGTH = 64;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// 静的メニュー。`?p=contact` のように URL にそのまま出るので slug には使わせない。
export const STATIC_PAGES = new Set([
  "contact",
  "create",
  "download",
  "privacy",
]);
const RESERVED_SLUGS = new Set([...STATIC_PAGES, "login"]);

export const PAGE_PARAM = "p";

/** 前後のハイフンを取る（`/^-+|-+$/` は長い入力でバックトラックが重くなるので使わない）。 */
const trimHyphens = (text: string): string => {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === "-") start++;
  while (end > start && text[end - 1] === "-") end--;
  return text.slice(start, end);
};

/** タイトルから slug の候補を作る。英数字が無いタイトル（日本語など）は空になる。 */
export const slugify = (text: string): string =>
  trimHyphens(
    trimHyphens(
      text
        .normalize("NFKD")
        .replaceAll(/[\u0300-\u036f]/g, "") // é → e のように、アクセントだけ落とす
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/g, "-"),
    ).slice(0, SLUG_MAX_LENGTH), // 切った位置がハイフンなら、もう一度取る
  );

/** slug が使えない理由を返す。使えるなら null。空は「slug なし」で、使える。 */
export const slugError = (slug: string): string | null => {
  if (!slug) return null;
  if (slug.length > SLUG_MAX_LENGTH)
    return `${SLUG_MAX_LENGTH} 文字以内にしてください`;
  if (!SLUG_PATTERN.test(slug))
    return "小文字の英数字と、単語の間のハイフン（-）だけが使えます";
  if (RESERVED_SLUGS.has(slug)) return `「${slug}」は予約されているので使えません`;
  return null;
};

export interface PageIndex {
  byId: Map<string, Content>;
  bySlug: Map<string, string>; // slug → id
  parentOf: Map<string, string>; // 子の id → 親の id
}

/** 親メニューの子ページの ID。公開一覧は本文を持たないので専用の項目を、管理用の一覧は本文の JSON を読む。 */
export const parentMenuChildren = (content: Content): string[] | null => {
  if (content.isParentMenu) return content.children ?? [];
  try {
    const data = JSON.parse(content.content || "{}");
    if (data?.isParentMenu === true) {
      return Array.isArray(data.children) ? data.children : [];
    }
  } catch {
    // 本文が JSON でなければ普通のページ
  }
  return null;
};

export const buildPageIndex = (contents: Content[]): PageIndex => {
  const byId = new Map<string, Content>();
  const bySlug = new Map<string, string>();
  const parentOf = new Map<string, string>();
  for (const content of contents) {
    byId.set(content.id, content);
    if (content.slug) bySlug.set(content.slug, content.id);
    for (const childId of parentMenuChildren(content) ?? []) {
      // 1つの子が複数の親に入っていたら、先に見つかった親を使う
      if (!parentOf.has(childId)) parentOf.set(childId, content.id);
    }
  }
  return { byId, bySlug, parentOf };
};

/** ページの `?p=` の値。slug が無ければ ID を使う。 */
export const pagePath = (menu: string, index: PageIndex | null): string => {
  if (STATIC_PAGES.has(menu) || !index) return menu;
  const own = index.byId.get(menu)?.slug ?? menu;
  const parentId = index.parentOf.get(menu);
  const parentSlug = parentId ? index.byId.get(parentId)?.slug : undefined;
  return parentSlug ? `${parentSlug}/${own}` : own;
};

/** `?p=` の値からページを探す。最後の区切りを slug、次に ID として引く。見つからなければ null。 */
export const resolvePagePath = (
  path: string,
  index: PageIndex | null,
): string | null => {
  const last = path.split("/").filter(Boolean).pop() ?? "";
  if (STATIC_PAGES.has(last)) return last;
  if (!index) return null;
  return index.bySlug.get(last) ?? (index.byId.has(last) ? last : null);
};

export const readPageParam = (): string | null =>
  new URLSearchParams(globalThis.location.search).get(PAGE_PARAM);

/** `?p=...` の部分。`URLSearchParams` は `/` を `%2F` にしてしまうので自前で組む。 */
export const pageQuery = (path: string): string =>
  `?${PAGE_PARAM}=${encodeURIComponent(path).replaceAll("%2F", "/")}`;

/** `?p=` 付きの URL。path が無ければ（デフォルトのページ）サイトのトップ。 */
export const pageUrl = (path: string | null): string => {
  const base = globalThis.location.pathname;
  return path ? `${base}${pageQuery(path)}` : base;
};
