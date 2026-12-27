import React, { useContext, useMemo, useState } from "react";
import { usePagePreviews } from "@/hooks/usePagePreviews";
import { parentMenuChildren } from "@/lib/pagePath";
import ContentLink from "./ContentLink";
import { LinkCardData } from "./linkCardFormat";
import { SiteLinksContext } from "./SiteLinksContext";

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

/**
 * ```linkcard ブロックの表示。
 *
 * サイトの中のページなら、書かれていない項目（画像・タイトル・説明）をそのページから
 * 補う。画像と説明の選び方は、親メニューのカルーセルと同じ（pagePreview.ts）。
 */
const LinkCard: React.FC<{ data: LinkCardData }> = ({ data }) => {
  const { findMenu, pageOf } = useContext(SiteLinksContext);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const host = hostOf(data.url);

  const menu = findMenu(data.url);
  const page = menu ? pageOf(menu) : undefined;
  const needsPreview = !data.image || !data.description;
  const previewPages = useMemo(
    // 親メニューは本文が JSON なので、画像や説明を取れない
    () =>
      page && needsPreview && parentMenuChildren(page) === null ? [page] : [],
    [page, needsPreview],
  );
  const preview = usePagePreviews(previewPages).get(page?.id ?? "");

  const image = data.image || preview?.image;
  const description = data.description || preview?.description;

  return (
    <ContentLink
      href={data.url}
      className="not-prose my-4 flex overflow-hidden rounded-lg border border-gray-600 bg-gray-800/80 no-underline transition-colors hover:border-cyan-400"
    >
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 p-4">
        <span className="line-clamp-2 font-semibold text-white">
          {data.title || page?.title || host}
        </span>
        {description && (
          <span className="line-clamp-2 text-sm text-gray-300">
            {description}
          </span>
        )}
        <span className="truncate text-xs text-gray-400">
          {data.siteName || host}
        </span>
      </div>
      {image && image !== failedImage && (
        <img
          src={image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedImage(image)}
          className="h-28 w-28 shrink-0 object-cover sm:h-32 sm:w-56"
        />
      )}
    </ContentLink>
  );
};

export default LinkCard;
