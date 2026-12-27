import React, { useMemo } from "react";
import { usePagePreviews } from "@/hooks/usePagePreviews";
import {
  PageIndex,
  pagePath,
  pageUrl,
  parentMenuChildren,
} from "@/lib/pagePath";
import { Content } from "@/types";
import { PageCarousel } from "./PageCarousel";

interface ParentPageProps {
  parent: Content;
  pageIndex: PageIndex;
  onOpen: (id: string) => void;
}

/** 親メニューのページ。子ページをカルーセルで見せる */
const ParentPage: React.FC<ParentPageProps> = ({
  parent,
  pageIndex,
  onOpen,
}) => {
  // 下書きは、ログイン中でも出さない（訪問者に見えるものと同じにする）
  const pages = useMemo(
    () =>
      (parentMenuChildren(parent) ?? [])
        .map((id) => pageIndex.byId.get(id))
        .filter(
          (page): page is Content =>
            page !== undefined && page.status !== "DRAFT",
        ),
    [parent, pageIndex],
  );
  const previews = usePagePreviews(pages);

  return (
    <div className="w-full min-w-0 pb-10">
      <h1 className="text-center">{parent.title}</h1>
      {pages.length > 0 ? (
        <PageCarousel
          key={parent.id}
          pages={pages}
          previews={previews}
          hrefFor={(id) => pageUrl(pagePath(id, pageIndex))}
          onOpen={onOpen}
        />
      ) : (
        <p className="mt-6 text-center text-gray-400">No pages yet</p>
      )}
    </div>
  );
};

export default ParentPage;
