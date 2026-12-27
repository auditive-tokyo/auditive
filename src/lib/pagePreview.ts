import { parseImageSrc } from "@/components/Content/shared/imageLayout";

/** ページの一覧（親メニューのカルーセル）に出す、画像と短い説明 */
export interface PagePreview {
  image: string | null;
  description: string;
}

// ``` か ~~~ で囲んだ部分（コードやリンクカード）。画像や説明の候補にしない
const withoutFences = (markdown: string): string => {
  const kept: string[] = [];
  let fence: string | null = null;
  for (const line of markdown.split("\n")) {
    const mark = /^\s{0,3}(```|~~~)/.exec(line)?.[1];
    if (fence) {
      if (mark === fence) fence = null;
    } else if (mark) {
      fence = mark;
      kept.push(""); // 前後の段落がつながらないように
    } else {
      kept.push(line);
    }
  }
  return kept.join("\n");
};

/** 本文で最初に出てくる画像。大きさや配置の指定（`#w=…`）は外す。 */
const firstImage = (body: string): string | null => {
  const markdownImage = /!\[[^\]]*\]\(\s*<?(https?:\/\/[^\s)>]+)/.exec(body);
  const htmlImage = /<img\s[^>]*?src=["'](https?:\/\/[^"']+)/i.exec(body);
  const found = [markdownImage, htmlImage]
    .filter((match) => match !== null)
    .sort((a, b) => a.index - b.index)[0];
  return found ? parseImageSrc(found[1]).url : null;
};

/** 最初の普通の段落を、記法を外した文字だけで返す。見出し・リスト・表・HTML は飛ばす。 */
const firstParagraph = (body: string): string => {
  for (const block of body.split(/\n\s*\n/)) {
    const text = block.trim();
    if (!text || /^(?:#|>|[-*+]\s|\d+[.)]\s|\||<|---|===)/.test(text)) continue;
    const plain = text
      .replaceAll(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replaceAll(/<[^>]*>/g, "")
      .replaceAll(/[*`~]/g, "")
      .replaceAll(/\s+/g, " ")
      .trim();
    if (plain) return plain;
  }
  return "";
};

export const pagePreview = (markdown: string): PagePreview => {
  const body = withoutFences(markdown);
  return { image: firstImage(body), description: firstParagraph(body) };
};
