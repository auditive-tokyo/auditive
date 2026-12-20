import { useEffect, useState } from "react";
import { getAdminContents } from "@/api/Content";
import { getAllContents } from "@/api/public";
import { buildPageIndex, PageIndex } from "@/lib/pagePath";

/**
 * URL（`?p=`）とページを対応づける索引。読み込み中は null。
 *
 * ログイン中は管理用の一覧（下書きを含む）、それ以外は公開一覧から作る。
 * 取得に失敗したら空の索引にする。null のままだと `?p=` で開いたページが
 * いつまでも読み込み中になるので、見つからない扱いにしてデフォルトのページへ逃がす。
 */
export const usePageIndex = (
  isAuthenticated: boolean,
  isAuthLoading: boolean,
): PageIndex | null => {
  const [index, setIndex] = useState<PageIndex | null>(null);

  useEffect(() => {
    if (isAuthLoading) return;
    let cancelled = false;
    const load = isAuthenticated ? getAdminContents : getAllContents;
    load()
      .then(buildPageIndex)
      .catch((error: unknown) => {
        console.error("Error fetching page index:", error);
        return buildPageIndex([]);
      })
      .then((built) => {
        if (!cancelled) setIndex(built);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isAuthLoading]);

  return index;
};
