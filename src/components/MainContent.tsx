import React from "react";
import BackgroundVideo from "./BackgroundVideo/BackgroundVideo";
import Content from "./Content/Content";

interface MainContentProps {
  activeMenu: string;
  onContentNotFound?: () => void;
  /** サイト設定を読み込めなかった（表示するページが決まらなければエラーを出す） */
  siteLoadError?: boolean;
}

const MainContent: React.FC<MainContentProps> = ({
  activeMenu,
  onContentNotFound,
  siteLoadError,
}) => {
  return (
    <main className="relative min-h-screen">
      <BackgroundVideo />
      <div className="relative w-full min-h-screen pt-[60px] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        <Content
          activeMenu={activeMenu}
          onContentNotFound={onContentNotFound}
          siteLoadError={siteLoadError}
        />
      </div>
    </main>
  );
};

export default MainContent;
