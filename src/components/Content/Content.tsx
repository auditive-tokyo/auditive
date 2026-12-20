import React, { Suspense, lazy } from "react";
import Contact from "./Contact/Contact";
import LoadError from "../LoadError";
const CreateContent = lazy(() => import("./CreateContent/CreateContent"));
const ShowContent = lazy(() => import("./ShowContent/ShowContent"));
import { VALID_MENU_OPTIONS } from "../Menu/Menu";

interface ContentProps {
  activeMenu: string;
  onContentNotFound?: () => void;
  siteLoadError?: boolean;
}

const Content: React.FC<ContentProps> = ({
  activeMenu,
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
      return <ShowContent id={activeMenu} onNotFound={onContentNotFound} />;
    }

    switch (activeMenu) {
      case "contact":
        return <Contact />;
      case "create":
        return <CreateContent />;
      default:
        return null;
    }
  };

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
