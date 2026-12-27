import React, { useRef, useState } from "react";
import { PagePreview } from "@/lib/pagePreview";
import { Content } from "@/types";

interface PageCarouselProps {
  pages: Content[];
  previews: ReadonlyMap<string, PagePreview>;
  hrefFor: (id: string) => string;
  onOpen: (id: string) => void;
}

const SWIPE_DISTANCE = 40; // これより短い動きはタップとみなす
const VISIBLE_SIDES = 2; // 中央の左右に見せる枚数

/** 中央から何枚ずれているか。輪になっているので、近い側から数える（右が正）。 */
const offsetFrom = (index: number, active: number, count: number): number => {
  const distance = (index - active + count) % count;
  return distance > count / 2 ? distance - count : distance;
};

const cardStyle = (offset: number): React.CSSProperties => {
  const depth = Math.abs(offset);
  const side = Math.sign(offset);
  const shift = depth === 0 ? 0 : 68 + (depth - 1) * 42;
  const scale = depth === 0 ? 1 : 0.7 - (depth - 1) * 0.12;
  return {
    transform: `translateX(${side * shift}%) rotateY(${side * -32}deg) scale(${scale})`,
    zIndex: 10 - depth,
    opacity: depth > VISIBLE_SIDES ? 0 : 1,
    // 透かすと後ろのカードと重なって読みにくいので、暗くして奥に見せる
    filter: depth === 0 ? undefined : `brightness(${1 - depth * 0.3})`,
  };
};

const CardFace: React.FC<{ title: string; preview?: PagePreview }> = ({
  title,
  preview,
}) => {
  const [imageFailed, setImageFailed] = useState(false);
  if (!preview) return null; // 読み込み中は地の色だけ
  if (preview.image && !imageFailed) {
    return (
      <span className="relative block h-full w-full">
        {/* 縦長の画像などで空く両脇を、ぼかした同じ画像で埋める */}
        <img
          src={preview.image}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-xl"
        />
        <img
          src={preview.image}
          alt=""
          draggable={false}
          onError={() => setImageFailed(true)}
          className="relative h-full w-full object-contain"
        />
      </span>
    );
  }
  // 画像の無いページ。ロゴの色（ピンクとオレンジ）の地にページの名前を置く
  return (
    <span className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_25%_15%,rgba(255,31,143,0.35),transparent_60%),radial-gradient(circle_at_80%_90%,rgba(255,140,30,0.3),transparent_60%)] p-6 text-2xl font-bold tracking-wide text-white/90 sm:text-3xl">
      {title}
    </span>
  );
};

const arrowClassName =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/25 text-xl transition-colors hover:border-cyan-400 hover:text-cyan-400";

/**
 * ページを1枚ずつ見せるカルーセル。中央の1枚を押すとそのページを開き、
 * 横の1枚を押すとそれが中央に来る。矢印・左右のキー・スワイプでも動く。
 */
export const PageCarousel: React.FC<PageCarouselProps> = ({
  pages,
  previews,
  hrefFor,
  onOpen,
}) => {
  const [activeId, setActiveId] = useState(pages[0].id);
  const swipeStart = useRef<number | null>(null);
  const swiped = useRef(false);

  const count = pages.length;
  // 見ていたページが一覧から消えたら先頭に戻す
  const active = Math.max(
    0,
    pages.findIndex((page) => page.id === activeId),
  );
  const activePage = pages[active];
  const move = (step: number) =>
    setActiveId(pages[(active + step + count) % count].id);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (count < 2) return;
    if (e.key === "ArrowLeft") move(-1);
    if (e.key === "ArrowRight") move(1);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (swipeStart.current === null) return;
    const distance = e.clientX - swipeStart.current;
    swipeStart.current = null;
    if (count < 2 || Math.abs(distance) < SWIPE_DISTANCE) return;
    swiped.current = true; // このあとに来る click でページを開かないように
    move(distance > 0 ? -1 : 1);
  };

  const handleCardClick = (e: React.MouseEvent, id: string) => {
    // スワイプの終わりの click は無視する（detail が 0 ならキーボードなので通す）
    if (swiped.current && e.detail !== 0) return;
    if (id === activePage.id) onOpen(id);
    else setActiveId(id);
  };

  const handleOpenClick = (e: React.MouseEvent) => {
    // 新しいタブで開く操作はブラウザに任せる
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    onOpen(activePage.id);
  };

  return (
    <section aria-label="Pages" onKeyDown={handleKeyDown}>
      {/* カードを同じマスに重ねる（高さがカードの大きさで決まる）。
          左右の余白を打ち消して、横のカードを画面の端まで見せる */}
      <div
        className="-mx-5 grid touch-pan-y select-none justify-items-center overflow-hidden py-6 [perspective:1200px] sm:-mx-8"
        onPointerDown={(e) => {
          swipeStart.current = e.clientX;
          swiped.current = false;
        }}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          swipeStart.current = null;
        }}
      >
        {pages.map((page, index) => {
          const offset = offsetFrom(index, active, count);
          const isHidden = Math.abs(offset) > VISIBLE_SIDES;
          return (
            <button
              key={page.id}
              type="button"
              onClick={(e) => handleCardClick(e, page.id)}
              aria-label={offset === 0 ? `Open ${page.title}` : `Show ${page.title}`}
              style={cardStyle(offset)}
              className={`aspect-[16/10] w-[72%] max-w-[520px] overflow-hidden rounded-xl border border-white/15 bg-[#1a1a1a] shadow-[0_20px_50px_rgba(0,0,0,0.6)] transition-[transform,opacity,filter,visibility] duration-500 ease-out [grid-area:1/1] motion-reduce:transition-none ${
                isHidden ? "invisible" : ""
              }`}
            >
              <CardFace title={page.title} preview={previews.get(page.id)} />
            </button>
          );
        })}
      </div>

      <div className="mx-auto flex max-w-[520px] items-center justify-between gap-4">
        {count > 1 && (
          <button
            type="button"
            onClick={() => move(-1)}
            aria-label="Previous page"
            className={arrowClassName}
          >
            ←
          </button>
        )}
        {/* 名前や説明の行数が違っても下が動かないよう、2行分の高さを取っておく */}
        <h2
          aria-live="polite"
          className={`flex min-w-0 flex-1 items-center justify-center text-center ${
            count > 1 ? "min-h-16" : ""
          }`}
        >
          {activePage.title}
        </h2>
        {count > 1 && (
          <button
            type="button"
            onClick={() => move(1)}
            aria-label="Next page"
            className={arrowClassName}
          >
            →
          </button>
        )}
      </div>

      <div className="mx-auto mt-4 max-w-[520px] text-center">
        <p
          className={`line-clamp-2 text-lg text-gray-300 ${count > 1 ? "min-h-14" : ""}`}
        >
          {previews.get(activePage.id)?.description}
        </p>
        <a
          href={hrefFor(activePage.id)}
          onClick={handleOpenClick}
          className="mt-4 inline-block rounded-full border border-white/25 px-6 py-3 transition-colors hover:border-cyan-400 hover:text-cyan-400"
        >
          View details
        </a>
      </div>
    </section>
  );
};

export default PageCarousel;
