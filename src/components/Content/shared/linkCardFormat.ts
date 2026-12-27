// ブログカードは markdown の中に、次のような ```linkcard ブロックとして書く。
//
//   ```linkcard
//   url: https://example.com/post
//   title: 記事のタイトル
//   description: 記事の説明
//   image: https://example.com/og.png
//   site: Example
//   ```
//
// タイトルや画像は貼ったときにサーバー（/admin/link-preview）から取って書き込む。
// 閲覧のたびに相手のサイトへ取りに行かないので、相手が落ちていてもカードは崩れない。
// 手で書き換えてもよい（url 以外は省略できる）。
//
// サイトの中のページは url だけでよい。書かれていない項目は、表示するときに
// そのページから補う（LinkCard.tsx）。

export const LINK_CARD_LANGUAGE = "linkcard";

export interface LinkCardData {
  url: string;
  title: string;
  description: string;
  image: string;
  siteName: string;
}

const FIELDS: [keyof LinkCardData, string][] = [
  ["url", "url"],
  ["title", "title"],
  ["description", "description"],
  ["image", "image"],
  ["siteName", "site"],
];

/** 1行に収め、ブロックを閉じてしまう ``` を取り除く。 */
const oneLine = (value: string): string =>
  value.replace(/`{3,}/g, "").replace(/\s+/g, " ").trim();

export const isHttpUrl = (value: string): boolean => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

export const buildLinkCardBlock = (data: LinkCardData): string => {
  const lines = FIELDS.map(([key, label]) => [label, oneLine(data[key])])
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`);
  return ["```" + LINK_CARD_LANGUAGE, ...lines, "```"].join("\n");
};

/** ブロックの中身を読む。url が http(s) でなければ null（カードにしない）。 */
export const parseLinkCard = (source: string): LinkCardData | null => {
  const data: LinkCardData = {
    url: "",
    title: "",
    description: "",
    image: "",
    siteName: "",
  };
  for (const line of source.split("\n")) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const label = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    const field = FIELDS.find(([, l]) => l === label);
    if (field) data[field[0]] = value;
  }
  if (!isHttpUrl(data.url)) return null;
  if (data.image && !isHttpUrl(data.image)) data.image = "";
  return data;
};
