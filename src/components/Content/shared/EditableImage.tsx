import React, { useEffect, useRef, useState } from "react";
import {
  buildImageSrc,
  ImageAlign,
  ImageDevice,
  ImageLayout,
  layoutStyle,
  parseImageSrc,
  snapWidth,
  WIDTH_STEP,
  widthFor,
} from "./imageLayout";
import DeviceToggle from "./DeviceToggle";
import type { ImageEdit } from "./ImageEditContext";

interface EditableImageProps {
  /** 本文に書いてあるままの URL（`#w=..&sw=..&align=..` 付き） */
  src: string;
  alt: string;
  title?: string;
  /** 画像の markdown が本文の何文字目から何文字目にあるか */
  start: number;
  end: number;
  edit: ImageEdit;
}

interface DragState {
  startX: number;
  startWidth: number;
  containerWidth: number;
  /** 指の動きを幅の変化に直す係数。中央寄せは両側に広がるので 2 倍、右寄せは向きが逆 */
  factor: number;
}

const ALIGN_BUTTONS: { align: ImageAlign; label: string }[] = [
  { align: "left", label: "Left" },
  { align: "center", label: "Center" },
  { align: "right", label: "Right" },
];

/** ツールバーの置き場所。小さい画像でもはみ出しにくいように、寄せた側にそろえる */
const TOOLBAR_POSITION: Record<ImageAlign, string> = {
  left: "left-0",
  center: "left-1/2 -translate-x-1/2",
  right: "right-0",
};

/** 要素の中身の幅（padding を除く）。画像の % はこの幅に対して決まる。 */
const contentWidth = (el: HTMLElement): number => {
  const style = getComputedStyle(el);
  return (
    el.clientWidth -
    Number.parseFloat(style.paddingLeft) -
    Number.parseFloat(style.paddingRight)
  );
};

/**
 * 管理画面の Preview に出す画像。クリックすると枠・角のつまみ・配置のボタンが出て、
 * つまみのドラッグで大きさ（本文の幅に対する %）を、ボタンで左・中央・右を変えられる。
 * 大きさは PC とスマホで別々に持てて、Preview で見ている方（device）の分を変える。
 * 変えた結果は、本文の画像の URL の `#w=..&sw=..&align=..` に書き戻す。
 */
const EditableImage: React.FC<EditableImageProps> = ({
  src,
  alt,
  title,
  start,
  end,
  edit,
}) => {
  const { onEdit, device, onDeviceChange } = edit;
  const [selected, setSelected] = useState(false);
  // ドラッグしているあいだの幅（%）。離したときに本文に書き戻す
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const { url, layout } = parseImageSrc(src);
  /** 今見ている画面の幅だけを差し替えた layout */
  const withWidth = (width: number | undefined): ImageLayout =>
    device === "sp" ? { ...layout, spWidth: width } : { ...layout, width };
  const shown = dragWidth === null ? layout : withWidth(dragWidth);
  const shownWidth = widthFor(shown, device);
  const align = shown.align ?? "left";

  // 画像の外をクリックするか Esc で選択を外す
  useEffect(() => {
    if (!selected) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setSelected(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [selected]);

  const commit = (next: ImageLayout) => {
    const nextSrc = buildImageSrc(src, next);
    if (nextSrc !== src) onEdit(start, end, src, nextSrc);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const wrapper = wrapperRef.current;
    const container = wrapper?.parentElement;
    if (!wrapper || !container) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startWidth: wrapper.getBoundingClientRect().width,
      containerWidth: contentWidth(container),
      factor: (align === "center" ? 2 : 1) * (align === "right" ? -1 : 1),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.containerWidth <= 0) return;
    const px = drag.startWidth + drag.factor * (e.clientX - drag.startX);
    setDragWidth(snapWidth((px / drag.containerWidth) * 100));
  };

  const handlePointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (dragWidth !== null) commit(withWidth(dragWidth));
    setDragWidth(null);
  };

  /** 今の幅（%）。まだ指定が無ければ、表示されている大きさから求める */
  const currentWidth = (): number | null => {
    const set = widthFor(layout, device);
    if (set !== undefined) return set;
    const wrapper = wrapperRef.current;
    const container = wrapper?.parentElement;
    if (!wrapper || !container) return null;
    const total = contentWidth(container);
    return total > 0 ? (wrapper.getBoundingClientRect().width / total) * 100 : null;
  };

  // つまみにフォーカスがあるとき、← → で刻みずつ変える
  const handleResizeKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const width = currentWidth();
    if (width === null) return;
    const delta = e.key === "ArrowRight" ? WIDTH_STEP : -WIDTH_STEP;
    commit(withWidth(snapWidth(width + delta)));
  };

  // SP の Reset はスマホ用の大きさだけを消す（PC と同じに戻る）。
  // PC の Reset は大きさと配置を消し、スマホ用の大きさは残す
  const reset = () =>
    commit(
      device === "sp"
        ? { ...layout, spWidth: undefined }
        : { spWidth: layout.spWidth },
    );

  // 切り替えると本文の幅が変わって画像の位置がずれるので、見えるところに戻す
  const changeDevice = (next: ImageDevice) => {
    onDeviceChange(next);
    requestAnimationFrame(() =>
      wrapperRef.current?.scrollIntoView({ block: "center" }),
    );
  };

  /** ツールバーに出す今の大きさ */
  const sizeLabel = (): string => {
    if (device === "sp" && shown.spWidth === undefined) return "= PC";
    return shownWidth === undefined ? "auto" : `${shownWidth}%`;
  };

  // 公開ページの画像と同じ並び・余白にする。画像は Tailwind の初期スタイルで
  // block なので、指定が無い画像も「元の大きさの block を左寄せ」になる
  const wrapperStyle: React.CSSProperties = {
    position: "relative",
    marginTop: "2em",
    marginBottom: "2em",
    ...layoutStyle(shown, device),
  };

  return (
    <span
      ref={wrapperRef}
      style={wrapperStyle}
      className={selected ? "outline outline-2 outline-cyan-400" : undefined}
    >
      <img
        src={url}
        alt={alt}
        title={title}
        loading="lazy"
        decoding="async"
        draggable={false}
        style={{
          margin: 0,
          display: "block",
          width: shownWidth === undefined ? undefined : "100%",
        }}
      />

      {!selected && (
        <button
          type="button"
          aria-label="Resize or align this image"
          title="Click to resize or align"
          onClick={() => setSelected(true)}
          className="absolute inset-0 cursor-pointer hover:outline hover:outline-2 hover:outline-cyan-400/60"
        />
      )}

      {selected && (
        <>
          <span
            className={`not-prose absolute top-0 z-10 flex -translate-y-full ${
              TOOLBAR_POSITION[align]
            } items-center gap-1 whitespace-nowrap rounded-t bg-gray-900/95 px-1 py-1 text-xs text-white`}
          >
            <DeviceToggle device={device} onChange={changeDevice} />
            {ALIGN_BUTTONS.map(({ align: value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={align === value}
                onClick={() => commit({ ...layout, align: value })}
                className={`rounded px-2 py-0.5 ${
                  align === value ? "bg-cyan-500" : "bg-gray-700 hover:bg-gray-600"
                }`}
              >
                {label}
              </button>
            ))}
            <span className="px-1 tabular-nums text-gray-300">
              {sizeLabel()}
            </span>
            <button
              type="button"
              onClick={reset}
              className="rounded bg-gray-700 px-2 py-0.5 hover:bg-gray-600"
            >
              Reset
            </button>
          </span>
          <button
            type="button"
            aria-label="Resize (drag, or use the arrow keys)"
            title="Drag to resize"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleResizeKey}
            className={`absolute bottom-0 z-10 h-4 w-4 touch-none rounded-sm border-2 border-white bg-cyan-500 ${
              align === "right"
                ? "left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize"
                : "right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize"
            }`}
          />
        </>
      )}
    </span>
  );
};

export default EditableImage;
