import React, { useState } from "react";
import { Video } from "./videoFormat";

/** 大きい順。動画によっては無いものがあるので、無ければ次を使う */
const thumbnails = ({ id, isVertical }: Video): string[] =>
  [isVertical ? "oardefault" : "maxresdefault", "hqdefault"].map(
    (name) => `https://i.ytimg.com/vi/${id}/${name}.jpg`,
  );

// YouTube は、無いサムネイルの代わりに幅 120px の灰色の画像を返す
const MISSING_THUMBNAIL_WIDTH = 120;

// 押したボタンが消えるので、キーボードの操作先をプレーヤーに移す
const focusOnMount = (frame: HTMLIFrameElement | null) => frame?.focus();

/**
 * ```video ブロックの表示。押すまではサムネイルだけを出し、押したらその場で
 * YouTube のプレーヤーに切り替える。見るまで YouTube のスクリプトを読み込まないので、
 * ページが軽く、訪問者に Cookie も付かない。
 */
const VideoCard: React.FC<{ video: Video & { title: string } }> = ({
  video,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [thumbnailIndex, setThumbnailIndex] = useState(0);
  const thumbnail: string | undefined = thumbnails(video)[thumbnailIndex];
  const showNextThumbnail = () => setThumbnailIndex((index) => index + 1);
  const label = video.title || "video";

  return (
    <div
      className={`not-prose relative mx-auto my-6 overflow-hidden rounded-lg border border-gray-600 bg-black transition-colors hover:border-cyan-400 ${
        video.isVertical ? "aspect-[9/16] max-w-[320px]" : "aspect-video"
      }`}
    >
      {isPlaying ? (
        <iframe
          ref={focusOnMount}
          src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&rel=0`}
          title={label}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          // 参照元を送らないと、YouTube が再生を断る（エラー 153）
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 h-full w-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setIsPlaying(true)}
          aria-label={`Play ${label}`}
          className="group absolute inset-0 h-full w-full"
        >
          {thumbnail && (
            <img
              src={thumbnail}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                if (e.currentTarget.naturalWidth <= MISSING_THUMBNAIL_WIDTH)
                  showNextThumbnail();
              }}
              onError={showNextThumbnail}
              className="h-full w-full object-cover"
            />
          )}
          <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 bg-black/60 transition-colors group-hover:border-cyan-400 group-hover:text-cyan-400">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="ml-1 h-7 w-7"
              fill="currentColor"
            >
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
          <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-gradient-to-t from-black/90 to-transparent p-4 pt-12 text-left">
            {video.title && (
              <span className="line-clamp-2 font-semibold text-white">
                {video.title}
              </span>
            )}
            <span className="text-xs text-gray-300">YouTube</span>
          </span>
        </button>
      )}
    </div>
  );
};

export default VideoCard;
