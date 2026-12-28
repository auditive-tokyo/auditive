// ブログカード（```linkcard）や動画（```video）のブロックに共通の書き方。
// 1行に1項目を「名前: 値」で書く。

/** 1行に収め、ブロックを閉じてしまう ``` を取り除く。 */
const oneLine = (value: string): string =>
  value.replace(/`{3,}/g, "").replace(/\s+/g, " ").trim();

/** ブロックを組み立てる。空の項目は書かない。 */
export const buildBlock = (
  language: string,
  fields: [name: string, value: string][],
): string => {
  const lines = fields
    .map(([name, value]) => [name, oneLine(value)])
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}: ${value}`);
  return ["```" + language, ...lines, "```"].join("\n");
};

/** ブロックの中身を読む。名前は小文字にそろえる。 */
export const readBlock = (source: string): Map<string, string> => {
  const fields = new Map<string, string>();
  for (const line of source.split("\n")) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    fields.set(
      line.slice(0, colon).trim().toLowerCase(),
      line.slice(colon + 1).trim(),
    );
  }
  return fields;
};
