import React from "react";
import Content from "./Content/Content";
import { PageIndex } from "@/lib/pagePath";

interface MainContentProps {
  activeMenu: string;
  /** ページの索引。読み込み中は null */
  pageIndex: PageIndex | null;
  onMenuClick: (menu: string) => void;
  onContentNotFound?: () => void;
  /** サイト設定を読み込めなかった（表示するページが決まらなければエラーを出す） */
  siteLoadError?: boolean;
}

const MainContent: React.FC<MainContentProps> = ({
  activeMenu,
  pageIndex,
  onMenuClick,
  onContentNotFound,
  siteLoadError,
}) => {
  return (
    <main className="relative min-h-screen">
      <div className="relative w-full min-h-screen pt-8 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        <Content
          activeMenu={activeMenu}
          pageIndex={pageIndex}
          onMenuClick={onMenuClick}
          onContentNotFound={onContentNotFound}
          siteLoadError={siteLoadError}
        />
      </div>
    </main>
  );
};

export default MainContent;
