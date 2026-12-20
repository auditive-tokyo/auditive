import { useEffect, useState } from "react";
import { getAdminContents, onContentsChanged } from "@/api/Content";
import { getAllContents } from "@/api/public";
import { buildPageIndex, PageIndex } from "@/lib/pagePath";

/**
 * URL（`?p=`）とページを対応づける索引。読み込み中は null。
 *
 * ログイン中は管理用の一覧（下書きを含む）、それ以外は公開一覧から作る。
 * ページを作成・更新・削除したら読み直す（読み直す間は前の索引を使い続ける）。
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
    // 読み直しが重なったら、最後に始めたものだけを使う
    let latest = 0;
    const load = isAuthenticated ? getAdminContents : getAllContents;
    const reload = () => {
      const request = ++latest;
      // 失敗は catch で空の索引にしているので、最後の then が失敗することはない
      void load()
        .then(buildPageIndex)
        .catch((error: unknown) => {
          console.error("Error fetching page index:", error);
          return buildPageIndex([]);
        })
        .then((built) => {
          if (!cancelled && request === latest) setIndex(built);
        });
    };
    reload();
    const unsubscribe = onContentsChanged(reload);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isAuthenticated, isAuthLoading]);

  return index;
};
