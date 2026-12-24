import type React from "react";

/**
 * 本文の画像の大きさと配置。URL の後ろの `#` に書いておく:
 *
 *   ![alt](https://.../abc.webp#w=60&align=center)
 *
 * - `w`: 本文の幅に対する %（10〜100）
 * - `align`: left / center / right（文章は回り込ませない。1行を占めて寄せるだけ）
 *
 * `#` から後ろはサーバーに送られないので、画像の読み込みには影響しない。
 * 何も付いていない画像は今まで通り（元の大きさ、本文の幅まで）に表示する。
 */
export type ImageAlign = "left" | "center" | "right";

export interface ImageLayout {
  /** 本文の幅に対する %。指定が無ければ undefined */
  width?: number;
  align?: ImageAlign;
}

export const MIN_WIDTH = 10;
export const MAX_WIDTH = 100;
/** ドラッグで変えた大きさは、この刻みに丸める */
export const WIDTH_STEP = 5;

const ALIGNS: readonly string[] = ["left", "center", "right"];

const splitHash = (src: string): [string, string] => {
  const at = src.indexOf("#");
  return at < 0 ? [src, ""] : [src.slice(0, at), src.slice(at + 1)];
};

/** 画像の URL から、読み込みに使う URL（`#` より前）と大きさ・配置を取り出す。 */
export const parseImageSrc = (src: string): { url: string; layout: ImageLayout } => {
  const [url, hash] = splitHash(src);
  const params = new URLSearchParams(hash);
  const layout: ImageLayout = {};
  const w = Number(params.get("w"));
  if (Number.isFinite(w) && w >= MIN_WIDTH && w <= MAX_WIDTH) layout.width = Math.round(w);
  const align = params.get("align");
  if (align && ALIGNS.includes(align)) layout.align = align as ImageAlign;
  return { url, layout };
};

/**
 * 画像の URL の大きさ・配置を書き換える。`#` に入っているほかの値はそのまま残す。
 * 大きさも配置も無くなったら `#` ごと消す。
 */
export const buildImageSrc = (src: string, layout: ImageLayout): string => {
  const [url, hash] = splitHash(src);
  const params = new URLSearchParams(hash);
  params.delete("w");
  params.delete("align");
  const own = new URLSearchParams();
  if (layout.width !== undefined) own.set("w", String(layout.width));
  if (layout.align) own.set("align", layout.align);
  const rest = params.toString();
  const next = [own.toString(), rest].filter(Boolean).join("&");
  return next ? `${url}#${next}` : url;
};

/** 大きさを 10〜100 に収め、刻みに丸める。 */
export const snapWidth = (percent: number): number =>
  Math.min(
    MAX_WIDTH,
    Math.max(MIN_WIDTH, Math.round(percent / WIDTH_STEP) * WIDTH_STEP),
  );

const MARGINS: Record<ImageAlign, Pick<React.CSSProperties, "marginLeft" | "marginRight">> = {
  left: { marginLeft: 0, marginRight: "auto" },
  center: { marginLeft: "auto", marginRight: "auto" },
  right: { marginLeft: "auto", marginRight: 0 },
};

/**
 * 大きさ・配置を表示に移すスタイル。指定が無ければ undefined（今まで通りの表示）。
 * 指定があるときは画像を1行を占めるブロックにして、その中で寄せる。
 */
export const layoutStyle = (layout: ImageLayout): React.CSSProperties | undefined => {
  if (layout.width === undefined && !layout.align) return undefined;
  return {
    display: "block",
    width: layout.width === undefined ? "fit-content" : `${layout.width}%`,
    maxWidth: "100%",
    ...MARGINS[layout.align ?? "left"],
  };
};

/**
 * 本文 source の start〜end（画像の markdown か <img> タグ）の中の URL を
 * next に置き換えた本文を返す。その範囲に URL が見つからなければ（本文が
 * 変わっていたら）null。
 */
export const replaceImageSrc = (
  source: string,
  start: number,
  end: number,
  src: string,
  next: string,
): string | null => {
  if (src === "") return null;
  const span = source.slice(start, end);
  const at = span.indexOf(src);
  if (at < 0) return null;
  return (
    source.slice(0, start) +
    span.slice(0, at) +
    next +
    span.slice(at + src.length) +
    source.slice(end)
  );
};
