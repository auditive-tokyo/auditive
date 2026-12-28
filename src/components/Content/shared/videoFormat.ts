import { buildBlock, readBlock } from "./blockFormat";

// 動画は markdown の中に、次のような ```video ブロックとして書く。
//
//   ```video
//   url: https://www.youtube.com/shorts/4G1fH4XLiQw
//   title: 動画のタイトル
//   ```
//
// 今は YouTube だけ。ほかのサービスを足すときは、URL の読み取り（parseVideoUrl）と、
// サムネイルとプレーヤー（VideoCard.tsx）を増やす。

export const VIDEO_LANGUAGE = "video";

export interface Video {
  /** YouTube の動画の ID */
  id: string;
  /** 縦長（Shorts）か */
  isVertical: boolean;
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);
const YOUTUBE_ID = /^[\w-]{11}$/;

/** 動画の URL を読む。対応していない URL は null。 */
export const parseVideoUrl = (value: string): Video | null => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const [first, second] = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") {
    id = first;
  } else if (YOUTUBE_HOSTS.has(url.hostname)) {
    if (first === "watch") id = url.searchParams.get("v");
    else if (["shorts", "embed", "live"].includes(first)) id = second;
  }
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return { id, isVertical: first === "shorts" };
};

/** 共有用の記号（`?si=…`）などを除いた URL。縦長かどうかは、この形で見分ける。 */
const videoUrl = ({ id, isVertical }: Video): string =>
  isVertical
    ? `https://www.youtube.com/shorts/${id}`
    : `https://www.youtube.com/watch?v=${id}`;

export const buildVideoBlock = (video: Video, title: string): string =>
  buildBlock(VIDEO_LANGUAGE, [
    ["url", videoUrl(video)],
    ["title", title],
  ]);

/** ブロックの中身を読む。対応していない URL なら null（動画として出さない）。 */
export const parseVideoBlock = (
  source: string,
): (Video & { title: string }) | null => {
  const fields = readBlock(source);
  const video = parseVideoUrl(fields.get("url") ?? "");
  return video && { ...video, title: fields.get("title") ?? "" };
};

/**
 * タイトルと、縦長かどうかを YouTube に聞く（API のキーは要らない）。
 * 縦長の動画でも `youtu.be/…` の形で共有されることがあるので、URL だけでは決めない。
 * 聞くときは必ず `/shorts/` の形にする（`watch?v=` だと、縦長でも横長の大きさが返る）。
 */
export const fetchVideoInfo = async (
  video: Video,
): Promise<Video & { title: string }> => {
  const url = encodeURIComponent(
    videoUrl({ id: video.id, isVertical: true }),
  );
  const res = await fetch(
    `https://www.youtube.com/oembed?format=json&url=${url}`,
  );
  if (!res.ok) throw new Error(`Failed to fetch video info: ${res.status}`);
  const info = (await res.json()) as {
    title?: string;
    width?: number;
    height?: number;
  };
  return {
    id: video.id,
    isVertical:
      info.width && info.height ? info.height > info.width : video.isVertical,
    title: info.title ?? "",
  };
};
