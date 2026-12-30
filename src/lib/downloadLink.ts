// ダウンロードページ（`?p=download`）を開くためのトークン。
//
// メールのリンクは `?p=download#t=<製品>.<トークン>`（お知らせの確認は `#news=…`）。
// index.html の先頭のスクリプトが、Google アナリティクスより先に `#` の後ろを
// sessionStorage に移して URL から消す。画面はここから読む。

/** index.html のスクリプトと同じ名前にすること */
const STORAGE_KEY = "dsp-link";
const PATTERN = /^#(t|news)=([a-z0-9-]+)\.([\w-]+)$/;

export interface DownloadLink {
  kind: "download" | "news";
  product: string;
  token: string;
}

export const readDownloadLink = (): DownloadLink | null => {
  const match = PATTERN.exec(sessionStorage.getItem(STORAGE_KEY) ?? "");
  if (!match) return null;
  return {
    kind: match[1] === "news" ? "news" : "download",
    product: match[2],
    token: match[3],
  };
};

/** 登録したあと、同じタブで読み込み直してもダウンロードページを開けるように覚えておく。 */
export const saveDownloadLink = (product: string, token: string): void => {
  sessionStorage.setItem(STORAGE_KEY, `#t=${product}.${token}`);
};
