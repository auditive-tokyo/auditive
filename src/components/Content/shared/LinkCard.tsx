import React, { useState } from "react";
import { LinkCardData } from "./linkCardFormat";

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

/** ```linkcard ブロックの表示。リンクは新しいタブで開く。 */
const LinkCard: React.FC<{ data: LinkCardData }> = ({ data }) => {
  const [imageFailed, setImageFailed] = useState(false);
  const host = hostOf(data.url);

  return (
    <a
      href={data.url}
      target="_blank"
      rel="noopener noreferrer"
      className="not-prose my-4 flex overflow-hidden rounded-lg border border-gray-600 bg-gray-800/80 no-underline transition-colors hover:border-cyan-400"
    >
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 p-4">
        <span className="line-clamp-2 font-semibold text-white">
          {data.title || host}
        </span>
        {data.description && (
          <span className="line-clamp-2 text-sm text-gray-300">
            {data.description}
          </span>
        )}
        <span className="truncate text-xs text-gray-400">
          {data.siteName || host}
        </span>
      </div>
      {data.image && !imageFailed && (
        <img
          src={data.image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className="h-28 w-28 shrink-0 object-cover sm:h-32 sm:w-56"
        />
      )}
    </a>
  );
};

export default LinkCard;
