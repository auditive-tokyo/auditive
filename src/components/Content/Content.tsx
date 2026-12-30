import React, { Suspense, lazy } from "react";
import Contact from "./Contact/Contact";
import Download from "./Download/Download";
import ParentPage from "./ParentPage/ParentPage";
import LoadError from "../LoadError";
import { PageIndex, parentMenuChildren } from "@/lib/pagePath";
const CreateContent = lazy(() => import("./CreateContent/CreateContent"));
const Privacy = lazy(() => import("./Privacy/Privacy"));
const ShowContent = lazy(() => import("./ShowContent/ShowContent"));
import { VALID_MENU_OPTIONS } from "../Menu/Menu";

interface ContentProps {
  activeMenu: string;
  /** ページの索引。読み込み中は null */
  pageIndex: PageIndex | null;
  onMenuClick: (menu: string) => void;
  onContentNotFound?: () => void;
  siteLoadError?: boolean;
}

const Content: React.FC<ContentProps> = ({
  activeMenu,
  pageIndex,
  onMenuClick,
  onContentNotFound,
  siteLoadError,
}) => {
  const renderContent = () => {
    // activeMenuが空の場合はローディング表示。サイト設定が読めずに決まらないなら、そう知らせる
    if (!activeMenu) {
      return siteLoadError ? (
        <LoadError message="Couldn't load the site. Please try again." />
      ) : (
        <div>Loading...</div>
      );
    }

    const staticMenus = VALID_MENU_OPTIONS.filter((menu) => menu !== "login");

    if (!staticMenus.includes(activeMenu)) {
      // 索引が来るまでは、親メニューかどうかが分からない
      if (!pageIndex) return <div>Loading...</div>;
      return <ShowContent id={activeMenu} onNotFound={onContentNotFound} />;
    }

    switch (activeMenu) {
      case "contact":
        return <Contact />;
      case "create":
        return <CreateContent />;
      case "download":
        return <Download />;
      case "privacy":
        return <Privacy />;
      default:
        return null;
    }
  };

  // 親メニューは本文が JSON なので、普通のページとしては出さない。
  // カルーセルを画面の端まで見せるので、本文の最大幅（content-wrapper）にも入れない
  const page = pageIndex?.byId.get(activeMenu);
  if (page && pageIndex && parentMenuChildren(page) !== null) {
    return (
      <div className="content-container">
        <ParentPage parent={page} pageIndex={pageIndex} onOpen={onMenuClick} />
      </div>
    );
  }

  return (
    <div className="content-container">
      <div className="content-wrapper">
        <Suspense fallback={<div>Loading...</div>}>
          {renderContent()}
        </Suspense>
      </div>
    </div>
  );
};

export default Content;
