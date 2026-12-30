import React, { useState, useEffect } from "react";
import Footer from "./components/Footer";
import Header from "./components/Header";
import MainContent from "./components/MainContent";
import { Menu, VALID_MENU_OPTIONS } from "./components/Menu/Menu";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import PrivateRoute from "./auth/PrivateRoute";
import Login from "./components/Content/Login/Login";
import CyberCursor from "./components/CyberCursor/CyberCursor";
import {
  SiteLinks,
  SiteLinksContext,
} from "./components/Content/shared/SiteLinksContext";
import { useSiteSettings } from "./hooks/useSiteSettings";
import { usePageIndex } from "./hooks/usePageIndex";
import {
  pagePath,
  pageUrl,
  PAGE_PARAM,
  readPageParam,
  resolvePagePath,
} from "./lib/pagePath";
import { parseSiteUrl } from "./lib/siteLink";

const SECRET_LOGIN_HASH = "#fxxking-login";

const STATIC_MENUS = new Set(VALID_MENU_OPTIONS.filter((m) => m !== "login"));

const STATIC_TITLES: Record<string, string> = {
  contact: "Contact",
  download: "Download",
  privacy: "Privacy Policy",
};

const currentUrl = () =>
  globalThis.location.pathname + globalThis.location.search;

const AppContent: React.FC = () => {
  const { isAuthenticated, isAuthLoading } = useAuth();
  const { defaultPageId, isLoading, loadError } = useSiteSettings();
  const pageIndex = usePageIndex(isAuthenticated, isAuthLoading);
  const [selectedMenu, setSelectedMenu] = useState<string | null>(null);
  // URL の `?p=` の値。メニューで選び直すまでは、これが表示するページを決める
  // （ページの特定には索引が要るので、読み込みが終わるまで保留になる）
  const [urlPath, setUrlPath] = useState<string | null>(readPageParam);
  const [showSecretLogin, setShowSecretLogin] = useState(false);

  // ハッシュ変更を監視
  useEffect(() => {
    const checkHash = () => {
      if (globalThis.location.hash === SECRET_LOGIN_HASH) {
        setShowSecretLogin(true);
        // ハッシュだけ消す（`?p=` は残す）
        globalThis.history.replaceState(null, "", currentUrl());
      }
    };
    checkHash();
    globalThis.addEventListener("hashchange", checkHash);
    return () => globalThis.removeEventListener("hashchange", checkHash);
  }, []);

  // ブラウザの戻る・進むで URL が変わったら、その `?p=` のページに切り替える
  useEffect(() => {
    const handlePopState = () => {
      setSelectedMenu(null);
      setUrlPath(readPageParam());
      setShowSecretLogin(false);
    };
    globalThis.addEventListener("popstate", handlePopState);
    return () => globalThis.removeEventListener("popstate", handlePopState);
  }, []);

  // `?p=` が指すページ。undefined は索引の読み込み待ち、null は見つからない
  const urlPage: string | null | undefined = (() => {
    if (!urlPath) return null;
    const found = resolvePagePath(urlPath, pageIndex);
    if (found) return found;
    return pageIndex ? null : undefined;
  })();

  // defaultPageIdの検証。ログインしていなければ、公開されているページか確かめる
  const validatedDefaultPageId = (() => {
    if (isAuthLoading || !defaultPageId) return null;
    if (isAuthenticated) return defaultPageId;
    if (STATIC_MENUS.has(defaultPageId)) return defaultPageId;
    if (!pageIndex) return null; // 索引の読み込みまではローディング表示
    return pageIndex.byId.has(defaultPageId) ? defaultPageId : "contact";
  })();

  const activeMenu: string = (() => {
    if (selectedMenu) return selectedMenu;
    if (urlPage === undefined) return ""; // `?p=` のページを特定中
    return urlPage ?? validatedDefaultPageId ?? "";
  })();

  // 表示するページの URL。デフォルトのページは `?p=` を付けず、サイトのトップ（/）にする
  const urlFor = (menu: string) =>
    menu === validatedDefaultPageId
      ? pageUrl(null)
      : pageUrl(pagePath(menu, pageIndex));

  // アドレスバーを表示中のページの正しい URL に書き換える。親メニューを組み替えたあとの
  // 古いリンクや ID で開いたページは今の `親/slug` に、デフォルトのページはトップに、
  // 見つからなければ `?p=` を外す。履歴は増やさない（戻るで同じページに戻るだけになるため）。
  // 索引とデフォルトの読み込みが終わるまでは待つ（途中の値で書き換えないように）
  useEffect(() => {
    if (!activeMenu || !pageIndex || validatedDefaultPageId === null) return;
    const canonical = urlFor(activeMenu);
    if (canonical !== currentUrl()) {
      globalThis.history.replaceState(null, "", canonical);
    }
  });

  // ブラウザのタブのタイトル
  useEffect(() => {
    const title =
      STATIC_TITLES[activeMenu] ?? pageIndex?.byId.get(activeMenu)?.title;
    document.title = title ? `${title} | AUDITIVE` : "AUDITIVE";
  }, [activeMenu, pageIndex]);

  const handleMenuClick = (menu: string) => {
    setSelectedMenu(menu);
    setUrlPath(null);
    setShowSecretLogin(false);
    const url = urlFor(menu);
    if (url !== currentUrl()) {
      globalThis.history.pushState(null, "", url);
      // 下のほうのリンクから開いても、次のページは先頭から見せる
      globalThis.scrollTo(0, 0);
    }
  };

  const siteLinks: SiteLinks = {
    findMenu: (href) => {
      const url = parseSiteUrl(href);
      // `/` 以外はファイル、`#` 付きは特別な URL なので、ブラウザに任せる
      if (url?.pathname !== "/" || url.hash) return null;
      const path = url.searchParams.get(PAGE_PARAM);
      return path ? resolvePagePath(path, pageIndex) : validatedDefaultPageId;
    },
    pageOf: (menu) => pageIndex?.byId.get(menu),
    openMenu: handleMenuClick,
  };

  const handleContentNotFound = () => {
    setSelectedMenu("contact");
    setUrlPath(null);
    globalThis.history.replaceState(null, "", pageUrl("contact"));
  };

  if ((isLoading || isAuthLoading) && !activeMenu) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-black/70">
        <div className="text-white text-xl">Loading...</div>
      </div>
    );
  }

  const renderContent = () => {
    if (showSecretLogin) {
      return <Login onLoginSuccess={() => setShowSecretLogin(false)} />;
    }
    if (activeMenu === "create") {
      return (
        <PrivateRoute>
          <MainContent
            activeMenu={activeMenu}
            pageIndex={pageIndex}
            onMenuClick={handleMenuClick}
            onContentNotFound={handleContentNotFound}
          />
        </PrivateRoute>
      );
    }
    return (
      <MainContent
        activeMenu={activeMenu}
        pageIndex={pageIndex}
        onMenuClick={handleMenuClick}
        onContentNotFound={handleContentNotFound}
        siteLoadError={loadError}
      />
    );
  };

  return (
    <div className="app-layout">
      <CyberCursor />
      <Header />
      <Menu activeMenu={activeMenu} onMenuClick={handleMenuClick} />
      <SiteLinksContext.Provider value={siteLinks}>
        {renderContent()}
        <Footer />
      </SiteLinksContext.Provider>
    </div>
  );
};

const App: React.FC = () => (
  <AuthProvider>
    <AppContent />
  </AuthProvider>
);

export default App;
