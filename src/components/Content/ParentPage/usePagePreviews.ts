import { useEffect, useState } from "react";
import { getContentBody } from "@/api/public";
import { PagePreview, pagePreview } from "@/lib/pagePreview";
import { Content } from "@/types";

const EMPTY: PagePreview = { image: null, description: "" };

/**
 * 各ページの本文から、画像と短い説明を取り出す。読み込み中のページは入っていない。
 *
 * 公開一覧は本文を持たないので1ページずつ取りに行く。取れなかったページは
 * 画像なしの扱いにする（ページ自体は開けるので、一覧は出す）。
 */
export const usePagePreviews = (
  pages: Content[],
): ReadonlyMap<string, PagePreview> => {
  const [previews, setPreviews] = useState<ReadonlyMap<string, PagePreview>>(
    new Map(),
  );

  useEffect(() => {
    let cancelled = false;
    for (const page of pages) {
      // 管理用の一覧は本文を持っているので、取りに行かない
      const body =
        page.content === undefined
          ? getContentBody(page.id)
          : Promise.resolve(page.content);
      void body
        .then(pagePreview)
        .catch((error: unknown) => {
          console.error("Error fetching page preview:", error);
          return EMPTY;
        })
        .then((preview) => {
          if (cancelled) return;
          setPreviews((prev) => new Map(prev).set(page.id, preview));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [pages]);

  return previews;
};
