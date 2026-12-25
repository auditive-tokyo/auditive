import type React from "react";

/**
 * 本文の画像の大きさと配置。URL の後ろの `#` に書いておく:
 *
 *   ![alt](https://.../abc.webp#w=30&sw=100&align=center)
 *
 * - `w`: 本文の幅に対する %（10〜100）
 * - `sw`: スマホ（幅 640px 未満）での %。無ければスマホでも `w` と同じ
 * - `align`: left / center / right（文章は回り込ませない。1行を占めて寄せるだけ）
 *
 * `#` から後ろはサーバーに送られないので、画像の読み込みには影響しない。
 * 何も付いていない画像は今まで通り（元の大きさ、本文の幅まで）に表示する。
 */
export type ImageAlign = "left" | "center" | "right";

/** どの画面での大きさか。sp は幅 640px 未満（Tailwind の `sm` より下）。 */
export type ImageDevice = "pc" | "sp";

/** sp になる画面の幅。index.css の `.content-image` と同じにしておくこと */
export const SP_MEDIA_QUERY = "(max-width: 639.98px)";

export interface ImageLayout {
  /** 本文の幅に対する %。指定が無ければ undefined */
  width?: number;
  /** スマホでの %。指定が無ければ width と同じ */
  spWidth?: number;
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

const parseWidth = (value: string | null): number | undefined => {
  const n = Number(value);
  return n >= MIN_WIDTH && n <= MAX_WIDTH ? Math.round(n) : undefined;
};

/** 画像の URL から、読み込みに使う URL（`#` より前）と大きさ・配置を取り出す。 */
export const parseImageSrc = (src: string): { url: string; layout: ImageLayout } => {
  const [url, hash] = splitHash(src);
  const params = new URLSearchParams(hash);
  const layout: ImageLayout = {
    width: parseWidth(params.get("w")),
    spWidth: parseWidth(params.get("sw")),
  };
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
  params.delete("sw");
  params.delete("align");
  const own = new URLSearchParams();
  if (layout.width !== undefined) own.set("w", String(layout.width));
  if (layout.spWidth !== undefined) own.set("sw", String(layout.spWidth));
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

/** その画面での幅（%）。スマホ用が無ければ PC と同じ。どちらも無ければ undefined */
export const widthFor = (
  layout: ImageLayout,
  device: ImageDevice,
): number | undefined =>
  device === "sp" ? (layout.spWidth ?? layout.width) : layout.width;

const cssWidth = (width: number | undefined): string =>
  width === undefined ? "fit-content" : `${width}%`;

/**
 * 画像を1行を占めるブロックにして、その中で寄せるスタイル（指定した画面での見え方）。
 * 管理画面の Preview 用。
 */
export const layoutStyle = (
  layout: ImageLayout,
  device: ImageDevice,
): React.CSSProperties => ({
  display: "block",
  width: cssWidth(widthFor(layout, device)),
  maxWidth: "100%",
  ...MARGINS[layout.align ?? "left"],
});

/**
 * 公開ページの画像に付けるクラスとスタイル。幅は CSS 変数で渡し、画面の幅による
 * 切り替えは index.css の `.content-image` で行う（インラインのスタイルではできない）。
 * 何も指定が無ければ undefined（今まで通りの表示）。
 */
export const responsiveLayout = (
  layout: ImageLayout,
): { className: string; style: React.CSSProperties } | undefined => {
  const { width, spWidth, align } = layout;
  if (width === undefined && spWidth === undefined && !align) return undefined;
  return {
    className: "content-image",
    style: {
      ...MARGINS[align ?? "left"],
      "--image-width": cssWidth(widthFor(layout, "pc")),
      "--image-width-sp": cssWidth(widthFor(layout, "sp")),
    } as React.CSSProperties,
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
