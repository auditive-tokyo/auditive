import { DspProduct, findDspProduct } from "@/lib/dspProducts";
import { readBlock } from "./blockFormat";

// 製品ページに、次のような ```download ブロックを書くと、登録してダウンロードする
// フォームが出る。
//
//   ```download
//   product: boombaby
//   ```
//
// 使える製品は src/lib/dspProducts.ts にある。

export const DOWNLOAD_LANGUAGE = "download";

/** ブロックの中身を読む。知らない製品なら undefined（フォームにしない）。 */
export const parseDownloadBlock = (source: string): DspProduct | undefined =>
  findDspProduct(readBlock(source).get("product"));
