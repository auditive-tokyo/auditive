import React, { useContext } from "react";
import { parseSiteUrl } from "@/lib/siteLink";
import { SiteLinksContext } from "./SiteLinksContext";

/** ページ内の見出しへのリンクやメール・電話は、いつでも今のタブのまま開く。 */
const isInPlace = (href?: string): boolean =>
  !href || href.startsWith("#") || /^(mailto|tel):/i.test(href);

/** 新しいタブで開く操作（⌘ や Ctrl を押しながらなど）でない、普通のクリックか。 */
const isPlainClick = (e: React.MouseEvent): boolean =>
  e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/**
 * 本文の中のリンク。外のサイトは新しいタブで、サイトの中は今のタブで開く。
 * サイトの中のページなら、読み込み直さずに切り替える。
 */
const ContentLink: React.FC<React.ComponentPropsWithoutRef<"a">> = ({
  href,
  children,
  ...props
}) => {
  const { findMenu, openMenu } = useContext(SiteLinksContext);

  if (!href || isInPlace(href)) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  }

  if (!openMenu || !parseSiteUrl(href)) {
    return (
      <a href={href} {...props} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }

  const handleClick = (e: React.MouseEvent) => {
    const menu = findMenu(href);
    // ページでなければ（ファイルなど）、ブラウザに任せて今のタブで開く
    if (!menu || !isPlainClick(e)) return;
    e.preventDefault();
    openMenu(menu);
  };

  return (
    <a href={href} {...props} target={undefined} onClick={handleClick}>
      {children}
    </a>
  );
};

export default ContentLink;
