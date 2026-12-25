import { createContext } from "react";
import type { ImageDevice } from "./imageLayout";

/**
 * 本文の画像の URL（`#w=..&sw=..&align=..` 付き）を書き換える。start〜end は、その画像の
 * markdown（または <img> タグ）が本文の何文字目から何文字目にあるか。
 */
export type ImageEditHandler = (
  start: number,
  end: number,
  src: string,
  nextSrc: string,
) => void;

export interface ImageEdit {
  onEdit: ImageEditHandler;
  /** Preview をどちらの画面として見せているか。大きさはその画面の分を変える */
  device: ImageDevice;
  onDeviceChange: (device: ImageDevice) => void;
}

/**
 * 管理画面の Preview でだけ値を入れる。入っていれば、画像をクリックして
 * 大きさ（ドラッグ）と配置（左・中央・右）を変えられる。公開ページでは null。
 *
 * コールバックを markdownComponents に直接渡さずに context にしているのは、
 * components が変わると画像が作り直されて、ドラッグの途中の状態が消えるため。
 */
export const ImageEditContext = createContext<ImageEdit | null>(null);
